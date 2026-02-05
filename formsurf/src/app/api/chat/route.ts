/**
 * POST /api/chat - AI-assisted form interactions with streaming responses.
 */

import { trace } from "@opentelemetry/api";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  type TextPart,
  type UIMessage,
} from "ai";
import { Effect, Tracer } from "effect";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getKnowledgeCollection } from "@/forms/types";
import { routing, type SupportedLocale } from "@/i18n/routing";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import {
  AIError,
  type MistralModerationError,
  type NotFoundError,
  SchemaError,
  ValidationError,
} from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AIService } from "@/lib/effect/services/AIService";
import { FormService } from "@/lib/effect/services/FormService";
import { GuardrailsService } from "@/lib/effect/services/GuardrailsService";
import { FieldStateSchema } from "@/lib/schemas/field-state";

/**
 * Creates a streamed assistant response with the guardrail blocked message.
 * Uses next-intl's getTranslations for proper server-side i18n in Route Handlers.
 */
async function createGuardrailBlockedResponse(
  locale: SupportedLocale,
): Promise<Response> {
  const t = await getTranslations({ locale, namespace: "chat" });
  const blockedMessage = t("blockedMessage");

  const messageId = generateId();
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      writer.write({ type: "text-start", id: messageId });
      writer.write({
        type: "text-delta",
        id: messageId,
        delta: blockedMessage,
      });
      writer.write({ type: "text-end", id: messageId });
    },
  });

  return createUIMessageStreamResponse({ stream });
}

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

    // Get guardrails service
    const guardrails = yield* GuardrailsService;

    // Extract text content from user messages
    const userMessageContents: string[] = [];
    for (const message of body.messages) {
      if (message.role === "user") {
        for (const part of message.parts) {
          if (part.type === "text" && typeof part.text === "string") {
            userMessageContents.push((part as TextPart).text);
          }
        }
      }
    }

    // Validate user messages with configurable guardrails
    // Handle guardrail errors with locale-aware response
    if (userMessageContents.length > 0) {
      yield* guardrails
        .validate({
          content: userMessageContents,
          guardrails: ["injection", "mistral-moderation"],
          type: "input",
        })
        .pipe(
          Effect.withSpan("chat.validateMessages"),
          Effect.catchTag("GuardrailError", (e) =>
            Effect.logWarning("Guardrail triggered", {
              type: e.type,
              guardrail: e.guardrail,
              category: e.category,
              message: e.message,
            }).pipe(
              Effect.flatMap(() =>
                Effect.tryPromise(() =>
                  createGuardrailBlockedResponse(body.locale),
                ),
              ),
              // Exit early by returning the response as if it were our final result
              Effect.flatMap((response) => Effect.die(response)),
            ),
          ),
        );
    }

    // Validate field state values for injection patterns
    yield* guardrails.validateFormData(body.fieldState).pipe(
      Effect.withSpan("chat.validateFieldState"),
      Effect.catchTag("GuardrailError", (e) =>
        Effect.logWarning("Guardrail triggered", {
          type: e.type,
          guardrail: e.guardrail,
          category: e.category,
          message: e.message,
        }).pipe(
          Effect.flatMap(() =>
            Effect.tryPromise(() =>
              createGuardrailBlockedResponse(body.locale),
            ),
          ),
          Effect.flatMap((response) => Effect.die(response)),
        ),
      ),
    );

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
      MistralModerationError: (e: MistralModerationError) =>
        Effect.logWarning("Mistral moderation API error", {
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              {
                error: "Content moderation service unavailable",
                code: "MODERATION_UNAVAILABLE",
              },
              { status: 503 },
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
    Effect.catchAllDefect((defect) => {
      // Handle early exit from guardrail validation (Response passed via Effect.die)
      if (defect instanceof Response) {
        return Effect.succeed(defect);
      }
      return Effect.logError("Unexpected error", {
        defect: String(defect),
      }).pipe(
        Effect.as(
          Response.json({ error: "Internal server error" }, { status: 500 }),
        ),
      );
    }),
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
