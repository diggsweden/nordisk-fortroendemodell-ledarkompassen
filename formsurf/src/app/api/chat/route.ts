/**
 * POST /api/chat - AI-assisted form interactions with streaming responses.
 */

import { trace } from "@opentelemetry/api";
import {
  consumeStream,
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  safeValidateUIMessages,
  type TextPart,
} from "ai";
import { Effect, Tracer } from "effect";
import { z } from "zod";
import { getKnowledgeCollection } from "@/forms/types";
import { routing } from "@/i18n/routing";
import { mergeToolOutputs } from "@/lib/ai/merge-tool-outputs";
import { preprocessFileAttachments } from "@/lib/ai/preprocess-file-parts";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import {
  AIError,
  type GuardrailError,
  type MistralModerationError,
  type NotFoundError,
  SchemaError,
  type StorageError,
  ValidationError,
} from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AIService } from "@/lib/effect/services/AIService";
import { ContextBudgetService } from "@/lib/effect/services/ContextBudgetService";
import { ConversationService } from "@/lib/effect/services/ConversationService";
import { FormService } from "@/lib/effect/services/FormService";
import { GuardrailsService } from "@/lib/effect/services/GuardrailsService";
import { FieldStateSchema } from "@/lib/schemas/field-state";

/**
 * Creates a streamed assistant response with a blocked message.
 * Pure stream creation function - i18n message is obtained from GuardrailsService.
 */
function createBlockedStreamResponse(
  blockedMessage: string,
  conversationId: string,
): Response {
  const messageId = generateId();
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      // Message start - required to indicate beginning of a new assistant message
      writer.write({ type: "start", messageId });
      // Text content
      writer.write({ type: "text-start", id: messageId });
      writer.write({
        type: "text-delta",
        id: messageId,
        delta: blockedMessage,
      });
      writer.write({ type: "text-end", id: messageId });
      // Send state update - CRITICAL: client blocks further sends until this is received
      // For blocked messages, we preserve the existing state (don't persist the blocked attempt)
      writer.write({
        type: "data-state-update",
        transient: true,
        data: {
          conversationId,
        },
      });
      // Signal stream completion - required for client to stop waiting
      writer.write({ type: "finish" });
    },
  });

  return createUIMessageStreamResponse({ stream });
}

// Request schema - message validation delegated to AI SDK's safeValidateUIMessages
const ChatRequestSchema = z.object({
  /** Conversation ID (client-generated UUID) */
  id: z.uuid(),
  /** Single message: user input OR assistant tool continuation (validated by AI SDK) */
  message: z.unknown(),
  formId: z.string().min(1, "formId is required"),
  fieldState: z.record(z.string(), FieldStateSchema),
  locale: z.enum(routing.locales),
  currentStep: z.number().optional(),
});

// Validated request type with properly typed message
type ChatRequest = Omit<z.infer<typeof ChatRequestSchema>, "message"> & {
  message: FormSurfUIMessage;
};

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

    // Validate message using AI SDK's built-in validation
    const messageValidation = yield* Effect.tryPromise({
      try: () =>
        safeValidateUIMessages<FormSurfUIMessage>({
          messages: [result.data.message],
        }),
      catch: (error) =>
        new ValidationError({
          field: "message",
          message: `Message validation failed: ${String(error)}`,
        }),
    });

    if (!messageValidation.success) {
      return yield* new SchemaError({
        schema: "UIMessage",
        message: "Invalid message format",
        issues: [{ path: "message", message: messageValidation.error.message }],
      });
    }

    const [validatedMessage] = messageValidation.data;

    return {
      ...result.data,
      message: validatedMessage,
    };
  });

function requestHandler(request: Request) {
  return Effect.gen(function* () {
    const body = yield* parseRequestBody(request).pipe(
      Effect.withSpan("chat.parseRequest"),
    );

    // Get guardrails service for validation
    const guardrails = yield* GuardrailsService;

    // Validate user messages with GuardrailsService (injection + Mistral moderation)
    if (body.message.role === "user") {
      const textParts: string[] = [];
      for (const part of body.message.parts) {
        if (part.type === "text" && typeof part.text === "string") {
          textParts.push((part as TextPart).text);
        }
      }

      if (textParts.length > 0) {
        yield* guardrails
          .validate({
            content: textParts,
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
                  guardrails.getBlockedMessage(body.locale, "chat"),
                ),
                Effect.map((message) =>
                  createBlockedStreamResponse(message, body.id),
                ),
                Effect.flatMap((response) => Effect.die(response)),
              ),
            ),
          );
      }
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
            guardrails.getBlockedMessage(body.locale, "field"),
          ),
          Effect.map((message) =>
            createBlockedStreamResponse(message, body.id),
          ),
          Effect.flatMap((response) => Effect.die(response)),
        ),
      ),
    );

    // Load or create conversation for server-side state management
    // Storage errors will propagate and fail the request (no fallback)
    const conversationService = yield* ConversationService;
    const {
      id: conversationId,
      conversation,
      isNew,
    } = yield* conversationService
      .loadOrCreate(body.id, body.formId)
      .pipe(Effect.withSpan("chat.loadConversation"));

    yield* Effect.logDebug("Conversation loaded", {
      conversationId,
      isNew,
      storedMessageCount: conversation.messages.length,
    });

    const form = yield* FormService.getById(body.formId, body.locale).pipe(
      Effect.withSpan("chat.loadForm", { attributes: { formId: body.formId } }),
    );

    const systemPrompt = yield* FormService.buildPromptContext({
      form,
      fieldState: body.fieldState,
      currentStep: body.currentStep,
      locale: body.locale,
    }).pipe(Effect.withSpan("chat.buildPrompt"));

    // Server has the conversation history, client sends single new message
    const storedMessages = conversation.messages;

    // Apply context budget to prevent overflow
    const budgetService = yield* ContextBudgetService;
    const budgetResult = yield* budgetService
      .applyBudget({
        messages: storedMessages,
        systemPrompt,
        newMessage: body.message,
        ragTokens: 15000, // Reserve space for RAG
      })
      .pipe(Effect.withSpan("chat.applyBudget"));

    if (budgetResult.wasTruncated) {
      yield* Effect.logInfo("Context truncated due to budget", {
        truncatedCount: budgetResult.truncatedCount,
        totalTokens: budgetResult.totalTokens,
      });

      // Persist truncated messages to storage so next request uses trimmed history
      yield* conversationService
        .replaceMessages(conversationId, budgetResult.messages)
        .pipe(
          Effect.tap(() =>
            Effect.logDebug("Truncated messages persisted", {
              conversationId,
              messageCount: budgetResult.messages.length,
            }),
          ),
          // Don't fail the request if truncation persistence fails
          Effect.catchAll((e) =>
            Effect.logWarning("Failed to persist truncated messages", {
              error: String(e),
              conversationId,
            }),
          ),
        );
    }

    // Combine budgeted history with new message, merging tool outputs if needed
    // When client sends an assistant message with tool outputs, merge with stored version
    const mergeResult = mergeToolOutputs(budgetResult.messages, body.message);

    // If we merged tool outputs into an existing message, persist immediately
    // This updates the stored message with outputs before AI continues
    if (mergeResult.mergedMessage !== null) {
      yield* conversationService
        .replaceMessages(conversationId, mergeResult.messages)
        .pipe(
          Effect.tap(() =>
            Effect.logDebug("Merged tool outputs persisted", {
              conversationId,
              mergedMessageId: mergeResult.mergedMessage?.id,
            }),
          ),
          Effect.withSpan("chat.persistMergedToolOutputs"),
        );
    }

    // Convert text-extractable file parts (txt, md, csv, docx, xlsx) to text
    // before sending to the model. Images and PDFs pass through unchanged.
    // Conversation binding ensures files belong to this conversation.
    const preprocessedMessages = yield* preprocessFileAttachments(
      mergeResult.messages,
      conversationId,
    ).pipe(Effect.withSpan("chat.preprocessFileAttachments"));

    const messages = yield* Effect.tryPromise({
      try: () => convertToModelMessages(preprocessedMessages),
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
        systemPrompt,
        aiConfig: form.aiConfiguration,
        abortSignal: request.signal,
        context: {
          conversationId,
          knowledgeCollection: getKnowledgeCollection(form.id),
          locale: body.locale,
          // Pass lastCitationIndex for O(1) citation index lookup (optimization)
          lastCitationIndex: conversation.lastCitationIndex,
        },
      })
      .pipe(Effect.withSpan("chat.streamAI"));

    return result.toUIMessageStreamResponse<FormSurfUIMessage>({
      originalMessages: mergeResult.messages as FormSurfUIMessage[],
      generateMessageId: generateId,
      consumeSseStream: consumeStream,
      onFinish: async ({ messages, isAborted, isContinuation }) => {
        await appRuntime.runPromise(
          conversationService
            .persistStreamResult(
              conversationId,
              messages,
              budgetResult.messages.length,
              { wasAborted: isAborted, isContinuation },
            )
            .pipe(
              Effect.withSpan("chat.persistStreamResult"),
              Effect.catchAll((e) =>
                Effect.logWarning("Failed to persist stream result", {
                  error: String(e),
                  conversationId,
                }),
              ),
            ),
        );
      },
    });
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
      StorageError: (e: StorageError) =>
        Effect.logError("Storage service error", {
          operation: e.operation,
          key: e.key,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              { error: "Storage service unavailable", code: "STORAGE_ERROR" },
              { status: 503 },
            ),
          ),
        ),
      GuardrailError: (e: GuardrailError) =>
        Effect.logError("Guardrail error", {
          type: e.type,
          guardrail: e.guardrail,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              {
                error: "Request blocked by safety guardrail",
                code: "GUARDRAIL_ERROR",
              },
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
