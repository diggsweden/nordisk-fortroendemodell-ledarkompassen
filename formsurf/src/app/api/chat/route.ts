/**
 * POST /api/chat - AI-assisted form interactions with streaming responses.
 */

import { trace } from "@opentelemetry/api";
import { convertToModelMessages, type TextPart, type UIMessage } from "ai";
import { Effect, Tracer } from "effect";
import { z } from "zod";
import { getKnowledgeCollection } from "@/forms/types";
import { routing } from "@/i18n/routing";
import {
  validateMessageContent,
  validateStringsForInjection,
} from "@/lib/ai/guardrails";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import {
  AIError,
  GuardrailError,
  type NotFoundError,
  SchemaError,
  ValidationError,
} from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AIService } from "@/lib/effect/services/AIService";
import { FormService } from "@/lib/effect/services/FormService";
import { FieldStateSchema } from "@/lib/schemas/field-state";

// For tool approval flows, we accept all messages (more permissive schema)
const messageSchema = z.object({
  id: z.string(),
  role: z.string(),
  parts: z.array(z.any()),
});

const ChatRequestSchema = z.object({
  formId: z.string().min(1, "formId is required"),
  fieldState: z.record(z.string(), FieldStateSchema),
  messages: z.array(messageSchema).min(1, "At least one message is required"),
  locale: z.enum(routing.locales),
  currentStep: z.number().optional(),
  messageId: z.string().optional(),
});

type ChatRequest = z.infer<typeof ChatRequestSchema>;

const parseRequestBody = (
  request: Request,
): Effect.Effect<ChatRequest, ValidationError | SchemaError> =>
  Effect.gen(function* () {
    const json: unknown = yield* Effect.tryPromise({
      try: () => request.json() as Promise<unknown>,
      catch: () =>
        new ValidationError({
          field: "body",
          message: "Invalid JSON in request body",
        }),
    });

    const result = ChatRequestSchema.safeParse(json);

    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));

      return yield* new SchemaError({
        schema: "ChatRequest",
        message: "Invalid request body",
        issues,
      });
    }

    return result.data;
  });

function requestHandler(request: Request) {
  return Effect.gen(function* () {
    const body = yield* parseRequestBody(request).pipe(
      Effect.withSpan("chat.parseRequest"),
    );

    // Validate messages for injection patterns
    for (const message of body.messages) {
      if (message.role === "user") {
        // Check text content in message parts
        for (const part of message.parts) {
          if (part.type === "text" && typeof part.text === "string") {
            if (!validateMessageContent((part as TextPart).text)) {
              return yield* new GuardrailError({
                type: "input",
                message: "Message contains prohibited content",
              });
            }
          }
        }
      }
    }

    // Validate field state values for injection patterns
    const fieldStateValidation = validateStringsForInjection(body.fieldState);
    if (!fieldStateValidation.valid) {
      return yield* new GuardrailError({
        type: "input",
        message: `Field "${fieldStateValidation.field}" contains prohibited content`,
      });
    }

    const form = yield* FormService.getById(body.formId, body.locale).pipe(
      Effect.withSpan("chat.loadForm", { attributes: { formId: body.formId } }),
    );

    const systemPrompt = yield* FormService.buildPromptContext({
      form,
      fieldState: body.fieldState,
      currentStep: body.currentStep,
      locale: body.locale,
    }).pipe(Effect.withSpan("chat.buildPrompt"));

    const messages = yield* Effect.tryPromise({
      try: () => convertToModelMessages(body.messages as UIMessage[]),
      catch: (error) =>
        new AIError({
          message: "Failed to convert messages to model messages",
          cause: error,
        }),
    });

    const aiService = yield* AIService;
    const result = yield* aiService
      .streamText({
        messages,
        messageId: body.messageId,
        systemPrompt,
        aiConfig: form.aiConfiguration,
        context: {
          knowledgeCollection: getKnowledgeCollection(form.id),
          locale: body.locale,
        },
      })
      .pipe(Effect.withSpan("chat.streamAI"));

    return result.toUIMessageStreamResponse<FormSurfUIMessage>();
  }).pipe(
    Effect.withSpan("chat.request", {
      attributes: { method: "POST", path: "/api/chat" },
    }),
    Effect.annotateLogs({ endpoint: "/api/chat" }),
    Effect.catchTags({
      NotFoundError: (e: NotFoundError) =>
        Effect.logWarning("Resource not found", {
          resource: e.resource,
          id: e.id,
        }).pipe(
          Effect.as(
            Response.json(
              { error: `${e.resource} not found: ${e.id}` },
              { status: 404 },
            ),
          ),
        ),
      GuardrailError: (e: GuardrailError) =>
        Effect.logWarning("Guardrail triggered", {
          type: e.type,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              {
                error:
                  e.type === "input"
                    ? "Your message could not be processed due to security restrictions"
                    : "Response blocked due to content policy",
                code: "GUARDRAIL_TRIGGERED",
                type: e.type,
              },
              { status: 400 },
            ),
          ),
        ),
      AIError: (e: AIError) =>
        Effect.logError("AI service error", {
          message: e.message,
          provider: e.provider,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message || "AI service error", provider: e.provider },
              { status: 500 },
            ),
          ),
        ),
      ValidationError: (e: ValidationError) =>
        Effect.logWarning("Validation error", {
          field: e.field,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message, field: e.field },
              { status: 400 },
            ),
          ),
        ),
      SchemaError: (e: SchemaError) =>
        Effect.logWarning("Schema validation error", {
          schema: e.schema,
          issues: e.issues,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message, issues: e.issues },
              { status: 400 },
            ),
          ),
        ),
    }),
    Effect.catchAllDefect((defect) =>
      Effect.logError("Unexpected error", { defect: String(defect) }).pipe(
        Effect.as(
          Response.json({ error: "Internal server error" }, { status: 500 }),
        ),
      ),
    ),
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
          }),
        ),
      )
    : handler;

  return appRuntime.runPromise(program);
}
