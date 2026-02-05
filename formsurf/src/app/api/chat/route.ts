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
import { z } from "zod";
import { getKnowledgeCollection } from "@/forms/types";
import { routing } from "@/i18n/routing";
import { deduplicateToolCallParts } from "@/lib/ai/dedupe-tool-calls";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import {
  AIError,
  type MistralModerationError,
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
import {
  GuardrailsService,
  hasInjectionPattern,
} from "@/lib/effect/services/GuardrailsService";
import { FieldStateSchema } from "@/lib/schemas/field-state";

/**
 * Creates a streamed assistant response with a blocked message.
 * Pure stream creation function - i18n message is obtained from GuardrailsService.
 */
function createBlockedStreamResponse(
  blockedMessage: string,
  conversationId?: string,
  stateHash?: string,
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
          conversationId: conversationId ?? "",
          stateHash: stateHash ?? "",
        },
      });
      // Signal stream completion - required for client to stop waiting
      writer.write({ type: "finish" });
    },
  });

  const headers: Record<string, string> = {};
  if (conversationId) {
    headers["X-Conversation-Id"] = conversationId;
  }

  return createUIMessageStreamResponse({ stream, headers });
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

    // Get guardrails service for validation
    const guardrails = yield* GuardrailsService;

    // Get the latest user message for validation (optimization: only validate new message)
    const newUserMessage = body.messages.at(-1);

    // Validate the new user message with GuardrailsService (injection + Mistral moderation)
    if (newUserMessage?.role === "user") {
      const textParts: string[] = [];
      for (const part of newUserMessage.parts) {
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
                  createBlockedStreamResponse(
                    message,
                    body.conversationId,
                    body.stateHash,
                  ),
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
            createBlockedStreamResponse(
              message,
              body.conversationId,
              body.stateHash,
            ),
          ),
          Effect.flatMap((response) => Effect.die(response)),
        ),
      ),
    );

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
        newMessage: newUserMessage as UIMessage | undefined,
        ragTokens: 15000, // Reserve space for RAG
      })
      .pipe(Effect.withSpan("chat.applyBudget"));

    if (budgetResult.wasTruncated) {
      yield* Effect.logInfo("Context truncated due to budget", {
        truncatedCount: budgetResult.truncatedCount,
        totalTokens: budgetResult.totalTokens,
      });

      // Persist truncated messages to storage so next request uses trimmed history
      // Skip if we're in stateless mode (empty stateHash)
      if (conversation.stateHash !== "") {
        yield* conversationService
          .replaceMessages(conversation.conversationId, budgetResult.messages)
          .pipe(
            Effect.tap((newHash) =>
              Effect.logDebug("Truncated messages persisted", {
                conversationId: conversation.conversationId,
                messageCount: budgetResult.messages.length,
                newHash: newHash.slice(0, 16),
              }),
            ),
            // Don't fail the request if truncation persistence fails
            Effect.catchAll((e) =>
              Effect.logWarning("Failed to persist truncated messages", {
                error: String(e),
                conversationId: conversation.conversationId,
              }),
            ),
          );
      }
    }

    // Combine budgeted history with new message
    const finalMessages = newUserMessage
      ? [...budgetResult.messages, newUserMessage as UIMessage]
      : budgetResult.messages;

    // Deduplicate tool calls before sending to API (handles existing corrupted data)
    const dedupedMessages = deduplicateToolCallParts(finalMessages);

    const messages = yield* Effect.tryPromise({
      try: () => convertToModelMessages(dedupedMessages),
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

    // Track conversation state for persistence in onFinish callback
    const conversationId = conversation.conversationId;
    const isStatelessMode = conversation.stateHash === "";

    // Create stream that wraps the AI response and sends state hash after persistence
    const stream = createUIMessageStream<FormSurfUIMessage>({
      originalMessages: dedupedMessages as FormSurfUIMessage[],
      // execute must be async and wait for onFinish to complete,
      // otherwise the stream closes before we can write the hash
      execute: async ({ writer }) => {
        // Promise that resolves when onFinish completes
        let resolveOnFinish: () => void;
        const onFinishComplete = new Promise<void>((resolve) => {
          resolveOnFinish = resolve;
        });

        // Get the inner stream from the AI result
        // sendFinish: false - we'll send finish after the hash is written
        const innerStream = result.toUIMessageStream<FormSurfUIMessage>({
          originalMessages: dedupedMessages as FormSurfUIMessage[],
          sendFinish: false,
          onFinish: async ({ messages: completedMessages }) => {
            try {
              // Skip persistence in stateless mode
              if (isStatelessMode) {
                // Still send the hash (empty) and finish for stateless mode
                writer.write({
                  type: "data-state-update",
                  transient: true,
                  data: {
                    conversationId,
                    stateHash: "",
                  },
                });
                writer.write({ type: "finish" });
                return;
              }

              // The completedMessages includes all messages (originalMessages + AI response)
              // We need to append only the new messages (user message + AI response)
              // Since we passed budgeted messages as originalMessages, new messages are at the end
              const newMessagesCount =
                completedMessages.length - budgetResult.messages.length;
              const newMessages = completedMessages.slice(-newMessagesCount);

              if (newMessages.length === 0) {
                writer.write({ type: "finish" });
                return;
              }

              // Deduplicate tool calls before persisting (prevents future corruption)
              const cleanNewMessages = deduplicateToolCallParts(newMessages);

              // Validate AI responses for compromise patterns before persisting
              // This prevents successful jailbreaks from poisoning conversation history
              // Use hasInjectionPattern for lightweight output validation
              for (const msg of cleanNewMessages) {
                if (msg.role === "assistant") {
                  for (const part of msg.parts) {
                    if (part.type === "text") {
                      if (hasInjectionPattern(part.text)) {
                        // Log the compromise but don't block - response already streamed
                        // Skip persistence to prevent poisoning future requests
                        console.warn(
                          "[chat/onFinish] Compromised AI response detected, skipping persistence:",
                          {
                            conversationId,
                            messageId: msg.id,
                          },
                        );
                        writer.write({ type: "finish" });
                        return;
                      }
                    }
                  }
                }
              }

              // Run the persistence effect and get the new hash
              const persistEffect = conversationService
                .appendMessages(conversationId, cleanNewMessages)
                .pipe(
                  Effect.tap((newHash) =>
                    Effect.logInfo("Messages persisted after streaming", {
                      conversationId,
                      newMessagesCount: newMessages.length,
                      newHash: newHash.slice(0, 16),
                    }),
                  ),
                );

              try {
                const newHash = await appRuntime.runPromise(persistEffect);

                // Send the updated hash as a transient data part
                // This will be received by the client via onData callback
                writer.write({
                  type: "data-state-update",
                  transient: true,
                  data: {
                    conversationId,
                    stateHash: newHash,
                  },
                });
              } catch {
                // Persistence failed - stream will still complete without hash update
                // Client will get a stale hash and may need to retry
              }

              // Send finish after hash is written
              writer.write({ type: "finish" });
            } finally {
              // Signal that onFinish is complete so execute can return
              resolveOnFinish();
            }
          },
        });

        // Merge the inner stream into the outer stream
        writer.merge(innerStream);

        // Wait for onFinish to complete before execute returns
        // This keeps the stream open until we've written the hash
        await onFinishComplete;
      },
    });

    // Create response with conversation ID header (hash is sent via stream)
    const response = createUIMessageStreamResponse({
      stream,
      headers: {
        "X-Conversation-Id": conversationId,
      },
    });

    return response;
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
