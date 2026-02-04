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
  type StateConflictError,
  type StorageError,
  ValidationError,
} from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AIService } from "@/lib/effect/services/AIService";
import { ContextBudgetService } from "@/lib/effect/services/ContextBudgetService";
import { ConversationService } from "@/lib/effect/services/ConversationService";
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
  /** Server-side conversation ID for context management */
  conversationId: z.string().uuid().optional(),
  /** SHA-256 hash of server-side message state for integrity validation */
  stateHash: z.string().optional(),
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

    // Validate messages for injection patterns (only validate user's new message)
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

    // Load or create conversation for server-side state management
    const conversationService = yield* ConversationService;
    const { conversation, isNew } = yield* conversationService
      .loadOrCreate(body.conversationId, body.formId, body.stateHash)
      .pipe(
        Effect.withSpan("chat.loadConversation"),
        // Fall back to stateless mode if storage unavailable
        Effect.catchTag("StorageError", (e: StorageError) =>
          Effect.logWarning("Storage unavailable, using stateless mode", {
            error: e.message,
          }).pipe(
            Effect.as({
              conversation: {
                conversationId: crypto.randomUUID(),
                formId: body.formId,
                messages: [],
                stateHash: "",
                lastCitationIndex: -1,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
              isNew: true,
            }),
          ),
        ),
      );

    yield* Effect.logDebug("Conversation loaded", {
      conversationId: conversation.conversationId,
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

    // Determine which messages to use:
    // - If we have server-side history, use it + new user message
    // - Otherwise, use client-provided messages (backward compatible)
    const newUserMessage = body.messages.at(-1) as UIMessage | undefined;
    const messagesToBudget =
      conversation.messages.length > 0
        ? conversation.messages
        : (body.messages as UIMessage[]);

    // Apply context budget to prevent overflow
    const budgetService = yield* ContextBudgetService;
    const budgetResult = yield* budgetService
      .applyBudget({
        messages: messagesToBudget,
        systemPrompt,
        newMessage: newUserMessage,
        ragTokens: 15000, // Reserve space for RAG
      })
      .pipe(Effect.withSpan("chat.applyBudget"));

    if (budgetResult.wasTruncated) {
      yield* Effect.logInfo("Context truncated due to budget", {
        truncatedCount: budgetResult.truncatedCount,
        totalTokens: budgetResult.totalTokens,
      });
    }

    // Combine budgeted history with new message
    const finalMessages = newUserMessage
      ? [...budgetResult.messages, newUserMessage]
      : budgetResult.messages;

    const messages = yield* Effect.tryPromise({
      try: () => convertToModelMessages(finalMessages),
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
          // Pass lastCitationIndex for O(1) citation index lookup (optimization)
          lastCitationIndex: conversation.lastCitationIndex,
        },
      })
      .pipe(Effect.withSpan("chat.streamAI"));

    // Create response with conversation headers
    const response = result.toUIMessageStreamResponse<FormSurfUIMessage>();

    // Add conversation management headers
    const headers = new Headers(response.headers);
    headers.set("X-Conversation-Id", conversation.conversationId);
    headers.set("X-State-Hash", conversation.stateHash);

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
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
      StateConflictError: (e: StateConflictError) =>
        Effect.logWarning("State conflict detected", {
          conversationId: e.conversationId,
          expected: e.expected.slice(0, 16),
          received: e.received.slice(0, 16),
        }).pipe(
          Effect.as(
            Response.json(
              {
                error: "Conversation state conflict. Please refresh and retry.",
                code: "STATE_CONFLICT",
                conversationId: e.conversationId,
              },
              { status: 409 },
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
