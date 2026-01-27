/**
 * POST /api/chat - AI-assisted form interactions with streaming responses.
 */

import { Effect, Tracer } from 'effect';
import { trace } from '@opentelemetry/api';
import { z } from 'zod';
import { convertToModelMessages, type UIMessage } from "ai";
import { appRuntime } from '@/lib/effect/runtime';
import {
  NotFoundError,
  AIError,
  ValidationError,
  SchemaError,
} from '@/lib/effect/errors';
import { FormService } from '@/lib/effect/services/FormService';
import { AIService } from '@/lib/effect/services/AIService';
import { FieldStateSchema } from '@/lib/schemas/field-state';
import type { FormSurfUIMessage } from '@/lib/ai/types';
import { getKnowledgeCollection } from '@/forms/types';

// For tool approval flows, we accept all messages (more permissive schema)
const messageSchema = z.object({
  id: z.string(),
  role: z.string(),
  parts: z.array(z.any()),
});


const ChatRequestSchema = z.object({
  formId: z.string().min(1, 'formId is required'),
  fieldState: z.record(z.string(), FieldStateSchema),
  messages: z.array(messageSchema).min(1, 'At least one message is required'),
  currentStep: z.number().optional(),
  locale: z.string().optional(),
});

type ChatRequest = z.infer<typeof ChatRequestSchema>;

const parseRequestBody = (
  request: Request
): Effect.Effect<ChatRequest, ValidationError | SchemaError> =>
  Effect.gen(function* () {
    const json: unknown = yield* Effect.tryPromise({
      try: () => request.json() as Promise<unknown>,
      catch: () =>
        new ValidationError({
          field: 'body',
          message: 'Invalid JSON in request body',
        }),
    });

    const result = ChatRequestSchema.safeParse(json);

    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));

      return yield* new SchemaError({
        schema: 'ChatRequest',
        message: 'Invalid request body',
        issues,
      });
    }

    return result.data;
  });

function requestHandler(request: Request) {
  return Effect.gen(function* () {
    yield* Effect.logInfo('Chat request received');

    const body = yield* parseRequestBody(request).pipe(
      Effect.withSpan('chat.parseRequest'),
      Effect.tapError((e) =>
        Effect.logWarning('Request validation failed', { error: e.message })
      )
    );

    yield* Effect.logDebug('Request parsed', {
      formId: body.formId,
      messageCount: body.messages.length,
    });

    const form = yield* FormService.getById(body.formId).pipe(
      Effect.withSpan('chat.loadForm', { attributes: { formId: body.formId } })
    );

    const systemPrompt = yield* FormService.buildPromptContext({
      form,
      fieldState: body.fieldState,
      currentStep: body.currentStep,
      locale: body.locale,
    }).pipe(Effect.withSpan('chat.buildPrompt'));

    const messages = yield* Effect.tryPromise({
      try: () => convertToModelMessages(body.messages as UIMessage[]),
      catch: (error) => new AIError({
        message: 'Failed to convert messages to model messages',
        cause: error,
      }),
    });

    const streamResult = yield* AIService.streamChat({
      messages,
      systemPrompt,
      aiConfig: form.aiConfiguration,
      context: { knowledgeCollection: getKnowledgeCollection(form.id) },
    }).pipe(Effect.withSpan('chat.streamAI'));

    yield* Effect.logInfo(streamResult.sources)
    yield* Effect.logInfo('Chat response streaming started');

    return streamResult.toUIMessageStreamResponse<FormSurfUIMessage>();
  }).pipe(
    Effect.withSpan('chat.request', {
      attributes: { method: 'POST', path: '/api/chat' },
    }),
    Effect.annotateLogs({ endpoint: '/api/chat' }),
    Effect.catchTags({
      NotFoundError: (e: NotFoundError) =>
        Effect.logWarning('Resource not found', {
          resource: e.resource,
          id: e.id,
        }).pipe(
          Effect.as(
            Response.json(
              { error: `${e.resource} not found: ${e.id}` },
              { status: 404 }
            )
          )
        ),
      AIError: (e: AIError) =>
        Effect.logError('AI service error', {
          message: e.message,
          provider: e.provider,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message || 'AI service error', provider: e.provider },
              { status: 500 }
            )
          )
        ),
      ValidationError: (e: ValidationError) =>
        Effect.logWarning('Validation error', {
          field: e.field,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json({ error: e.message, field: e.field }, { status: 400 })
          )
        ),
      SchemaError: (e: SchemaError) =>
        Effect.logWarning('Schema validation error', {
          schema: e.schema,
          issues: e.issues,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message, issues: e.issues },
              { status: 400 }
            )
          )
        ),
    }),
    Effect.catchAllDefect((defect) =>
      Effect.logError('Unexpected error', { defect: String(defect) }).pipe(
        Effect.as(
          Response.json({ error: 'Internal server error' }, { status: 500 })
        )
      )
    )
  );
}

export async function POST(request: Request): Promise<Response> {
  const handler = requestHandler(request);

  const spanContext = trace.getActiveSpan()?.spanContext();
  const program = spanContext
    ? handler.pipe(
        Effect.withParentSpan(
          Tracer.externalSpan({
            spanId: spanContext.spanId,
            traceId: spanContext.traceId,
            sampled: (spanContext.traceFlags & 1) !== 0,
          })
        )
      )
    : handler;

  return appRuntime.runPromise(program);
}

export const dynamic = 'force-dynamic';
