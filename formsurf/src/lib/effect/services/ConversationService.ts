/**
 * Conversation storage service for server-side message management.
 *
 * This service handles:
 * - Server-side conversation storage in Valkey
 * - Message append operations
 * - Context integrity verification
 * - Transparent attachment hydration/dehydration (via AttachmentHydrationService)
 *
 * Messages returned by this service are always **hydrated** (FileParts replaced
 * with tagged TextParts containing inlined file content). Messages passed to
 * save/persist methods are automatically **dehydrated** (tagged TextParts
 * converted back to FileParts) before storage.
 *
 * The actual storage backend (Valkey or in-memory) is injected via
 * the StorageBackend dependency.
 */
import "server-only";

import { safeValidateUIMessages } from "ai";
import { Context, Effect, Layer } from "effect";
import {
  type MergeResult,
  mergeToolOutputs,
} from "@/lib/ai/merge-tool-outputs";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import { StoredConversationSchema } from "@/lib/schemas/conversation";
import { GuardrailError, NotFoundError, type StorageError } from "../errors";
import { AttachmentHydrationService } from "./AttachmentHydrationService";
import { hasInjectionPattern } from "./GuardrailsService";
import { StorageBackend } from "./StorageBackend";
import { ValidatedMessages } from "./types";

// =============================================================================
// Constants
// =============================================================================

/**
 * Key prefix for conversation storage.
 */
const CONVERSATION_KEY_PREFIX = "conversation:";

/**
 * Default TTL for conversations (24 hours in seconds).
 */
const CONVERSATION_TTL_SECONDS = 86400;

// =============================================================================
// Types
// =============================================================================

/**
 * Data structure for stored conversations.
 * Note: ID is NOT stored - it's the key in Valkey.
 */
export type StoredConversation = {
  /** Form this conversation belongs to */
  formId: string;
  /** Server-verified message history */
  messages: FormSurfUIMessage[];
  /** Last citation index used (for RAG optimization) */
  lastCitationIndex: number;
  /** ISO timestamp of creation */
  createdAt: string;
  /** ISO timestamp of last update */
  updatedAt: string;
};

/**
 * Result of loading or creating a conversation.
 */
export type LoadOrCreateResult = {
  /** The conversation ID (not stored, returned separately) */
  id: string;
  /** The conversation data */
  conversation: StoredConversation;
  /** Validated messages ready for AI consumption */
  validatedMessages: ValidatedMessages;
  /** Whether this is a newly created conversation */
  isNew: boolean;
};

// =============================================================================
// Validation Utilities
// =============================================================================

/**
 * Extract text content from a message for validation.
 */
function getMessageText(message: FormSurfUIMessage): string {
  return message.parts
    .filter(
      (part): part is { type: "text"; text: string } => part.type === "text",
    )
    .map((part) => part.text)
    .join(" ");
}

/**
 * Parse stored conversation JSON with schema validation only.
 * Use this for mutation operations where we're about to modify data anyway.
 *
 * @param jsonString - Raw JSON from storage
 * @param conversationId - ID for logging (not stored in data)
 */
function parseConversationSchema(
  jsonString: string,
  conversationId: string,
): Effect.Effect<StoredConversation, GuardrailError> {
  return Effect.gen(function* () {
    const parsed = yield* Effect.try({
      try: () => JSON.parse(jsonString),
      catch: () =>
        new GuardrailError({
          type: "storage",
          guardrail: "schema",
          message: "Stored conversation is not valid JSON",
        }),
    });

    // First, validate the non-message fields with Zod
    const zodResult = StoredConversationSchema.safeParse(parsed);

    if (!zodResult.success) {
      yield* Effect.logWarning(
        "[ConversationService] Schema validation failed",
        {
          conversationId,
          issues: zodResult.error.issues,
        },
      );
      return yield* new GuardrailError({
        type: "storage",
        guardrail: "schema",
        message: `Stored conversation failed schema validation: ${zodResult.error.issues[0]?.message ?? "unknown error"}`,
      });
    }

    // Skip message validation if empty (nothing to validate)
    if (zodResult.data.messages.length === 0) {
      return {
        formId: zodResult.data.formId,
        messages: [],
        lastCitationIndex: zodResult.data.lastCitationIndex,
        createdAt: zodResult.data.createdAt,
        updatedAt: zodResult.data.updatedAt,
      };
    }

    // Validate messages with AI SDK
    const messageValidation = yield* Effect.tryPromise({
      try: () =>
        safeValidateUIMessages<FormSurfUIMessage>({
          messages: zodResult.data.messages,
        }),
      catch: (error) =>
        new GuardrailError({
          type: "storage",
          guardrail: "schema",
          message: `Message validation failed: ${String(error)}`,
        }),
    });

    if (!messageValidation.success) {
      yield* Effect.logWarning(
        "[ConversationService] Message validation failed",
        {
          conversationId,
          error: messageValidation.error,
        },
      );
      return yield* new GuardrailError({
        type: "storage",
        guardrail: "schema",
        message: `Stored messages failed validation: ${messageValidation.error.message}`,
      });
    }

    return {
      formId: zodResult.data.formId,
      messages: messageValidation.data,
      lastCitationIndex: zodResult.data.lastCitationIndex,
      createdAt: zodResult.data.createdAt,
      updatedAt: zodResult.data.updatedAt,
    };
  });
}

/**
 * Parse and validate stored conversation JSON.
 * Returns Effect that fails with GuardrailError if:
 * - JSON fails Zod schema validation
 * - Messages fail AI SDK validation
 * - Any user message contains injection patterns
 *
 * Use this for read operations where messages will be sent to the AI.
 *
 * @param jsonString - Raw JSON from storage
 * @param conversationId - ID for logging (not stored in data)
 */
function parseAndValidateConversation(
  jsonString: string,
  conversationId: string,
): Effect.Effect<StoredConversation, GuardrailError> {
  return Effect.gen(function* () {
    const conversation = yield* parseConversationSchema(
      jsonString,
      conversationId,
    );

    // Re-validate user messages for injection patterns
    // This defends against storage poisoning attacks
    for (const message of conversation.messages) {
      if (message.role === "user") {
        const text = getMessageText(message);
        if (hasInjectionPattern(text)) {
          yield* Effect.logWarning(
            "[ConversationService] Poisoned message detected in storage",
            { conversationId, messageId: message.id },
          );
          return yield* new GuardrailError({
            type: "storage",
            guardrail: "injection",
            message: "Stored conversation contains poisoned user message",
          });
        }
      }
    }

    return conversation;
  });
}

// =============================================================================
// Service
// =============================================================================

/**
 * Service for storing and managing conversation state server-side.
 *
 * Provides:
 * - Server-side conversation storage with transparent attachment hydration/dehydration
 * - Message append operations
 * - Citation index tracking for RAG optimization
 * - Incoming message hydration for the AI pipeline
 *
 * Messages returned by load operations are always hydrated (FileParts replaced
 * with tagged TextParts). Messages passed to save/persist methods are
 * automatically dehydrated before storage.
 *
 * @example
 * ```typescript
 * const conversations = yield* ConversationService;
 * const { id, conversation, validatedMessages } = yield* conversations.loadOrCreate(
 *   body.id,
 *   body.formId
 * );
 * // validatedMessages.messages are hydrated — ready for merge/budget/streamText
 *
 * // Hydrate incoming client message
 * const hydratedMsg = yield* conversations.hydrateMessage(body.message, id);
 *
 * // Persist — dehydration is automatic
 * yield* conversations.replaceMessages(id, messages);
 * ```
 */
export class ConversationService extends Context.Service<ConversationService>()(
  "ConversationService",
  {
    make: Effect.gen(function* () {
      const storage = yield* StorageBackend;
      const hydration = yield* AttachmentHydrationService;

      const service = {
        /**
         * Load an existing conversation or create a new one.
         *
         * @param conversationId - Optional existing conversation ID
         * @param formId - Form identifier
         * @returns Effect yielding { id, conversation, isNew }
         */
        loadOrCreate: (
          conversationId: string | undefined,
          formId: string,
        ): Effect.Effect<LoadOrCreateResult, StorageError | GuardrailError> =>
          Effect.gen(function* () {
            // If no conversation ID, create new
            if (!conversationId) {
              const newId = crypto.randomUUID();
              const now = new Date().toISOString();

              const conversation: StoredConversation = {
                formId,
                messages: [],
                lastCitationIndex: -1,
                createdAt: now,
                updatedAt: now,
              };

              const key = `${CONVERSATION_KEY_PREFIX}${newId}`;
              yield* storage.set(key, JSON.stringify(conversation), {
                ttlSeconds: CONVERSATION_TTL_SECONDS,
              });

              yield* Effect.logDebug("Created new conversation", { newId });

              return {
                id: newId,
                conversation,
                validatedMessages: new ValidatedMessages({ messages: [] }),
                isNew: true,
              };
            }

            // Load existing conversation
            const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
            const result = yield* storage.get(key);

            if (result === null) {
              // Conversation expired or not found - create new with same ID
              const now = new Date().toISOString();

              const conversation: StoredConversation = {
                formId,
                messages: [],
                lastCitationIndex: -1,
                createdAt: now,
                updatedAt: now,
              };

              yield* storage.set(key, JSON.stringify(conversation), {
                ttlSeconds: CONVERSATION_TTL_SECONDS,
              });

              yield* Effect.logDebug("Conversation expired, created new", {
                conversationId,
              });

              return {
                id: conversationId,
                conversation,
                validatedMessages: new ValidatedMessages({ messages: [] }),
                isNew: true,
              };
            }

            // Parse and validate stored conversation (schema + injection re-validation)
            const conversation = yield* parseAndValidateConversation(
              result,
              conversationId,
            );

            // Hydrate: FileParts → tagged TextParts with inlined file content.
            // Callers always receive hydrated messages — no format awareness needed.
            const hydratedMessages = yield* hydration.hydrate(
              conversation.messages,
              conversationId,
            );

            yield* Effect.logDebug("Loaded conversation", {
              id: conversationId,
              messageCount: conversation.messages.length,
            });

            return {
              id: conversationId,
              conversation,
              validatedMessages: new ValidatedMessages({
                messages: hydratedMessages,
              }),
              isNew: false,
            };
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("conversation.loadOrCreate", {
              attributes: { conversationId: conversationId ?? "new", formId },
            }),
          ),

        /**
         * Append new messages to a conversation.
         *
         * @param conversationId - Conversation to update
         * @param newMessages - Messages to append
         * @param lastCitationIndex - Optional updated citation index
         */
        appendMessages: (
          conversationId: string,
          newMessages: FormSurfUIMessage[],
          lastCitationIndex?: number,
        ): Effect.Effect<void, StorageError | NotFoundError | GuardrailError> =>
          Effect.gen(function* () {
            const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
            const result = yield* storage.get(key);

            if (result === null) {
              return yield* new NotFoundError({
                resource: "Conversation",
                id: conversationId,
              });
            }

            const conversation = yield* parseConversationSchema(
              result,
              conversationId,
            );

            // Dehydrate and append new messages
            conversation.messages = [
              ...conversation.messages,
              ...hydration.dehydrate(newMessages),
            ];
            conversation.updatedAt = new Date().toISOString();

            // Update citation index if provided
            if (lastCitationIndex !== undefined) {
              conversation.lastCitationIndex = lastCitationIndex;
            }

            // Save updated conversation (refresh TTL)
            yield* storage.set(key, JSON.stringify(conversation), {
              ttlSeconds: CONVERSATION_TTL_SECONDS,
            });

            yield* Effect.logDebug("Updated conversation", {
              id: conversationId,
              totalMessages: conversation.messages.length,
            });
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("conversation.appendMessages", {
              attributes: {
                conversationId,
                messageCount: newMessages.length,
              },
            }),
          ),

        /**
         * Persist new messages from a completed AI stream.
         *
         * Handles two cases:
         * 1. **New messages** — appends them to storage (normal user→assistant flow).
         * 2. **Continuation** — the AI SDK updated the last original message in-place
         *    (e.g. tool call → tool result → text answer). The array length doesn't
         *    change, so we replace the last stored message with the updated version.
         *
         * Validates assistant messages for injection patterns before persisting.
         * Skips persistence silently if no changes or if a compromised response is detected.
         *
         * @param conversationId - Conversation to update
         * @param completedMessages - All messages after AI stream completes (original + new)
         * @param originalMessageCount - Count of messages before AI stream started
         * @param options.wasAborted - Whether the stream was aborted by the client
         * @param options.isContinuation - Whether the AI SDK treated this as a continuation
         *   of the last original message (tool call flow) rather than a new message
         */
        persistStreamResult: (
          conversationId: string,
          completedMessages: FormSurfUIMessage[],
          originalMessageCount: number,
          options?: { wasAborted?: boolean; isContinuation?: boolean },
        ): Effect.Effect<void, StorageError | NotFoundError | GuardrailError> =>
          Effect.gen(function* () {
            // Dehydrate upfront: completedMessages may contain hydrated user
            // messages from the original set. Only assistant messages are new,
            // but dehydrating all is safe (no-op for non-user messages).
            const dehydrated = hydration.dehydrate(completedMessages);

            const { wasAborted, isContinuation } = options ?? {};
            const newMessagesCount = dehydrated.length - originalMessageCount;

            // ── Continuation: last message was updated in-place ────────────
            // When the AI SDK continues from tool results, it replaces the last
            // original message (adding text parts) rather than appending a new one.
            // The array length stays the same → newMessagesCount is 0, but we
            // still need to persist the updated message.
            if (isContinuation && newMessagesCount <= 0) {
              const updatedMessage = dehydrated[dehydrated.length - 1];

              if (!updatedMessage) {
                return;
              }

              // Validate for injection before persisting
              if (updatedMessage.role === "assistant") {
                const text = getMessageText(updatedMessage);
                if (hasInjectionPattern(text)) {
                  yield* Effect.logWarning(
                    "Compromised AI continuation detected, skipping persistence",
                    { conversationId, messageId: updatedMessage.id },
                  );
                  return;
                }
              }

              const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
              const result = yield* storage.get(key);

              if (result === null) {
                return yield* new NotFoundError({
                  resource: "Conversation",
                  id: conversationId,
                });
              }

              const conversation = yield* parseConversationSchema(
                result,
                conversationId,
              );

              // Replace the last stored message with the updated version
              if (conversation.messages.length > 0) {
                conversation.messages[conversation.messages.length - 1] =
                  updatedMessage;
              } else {
                // Edge case: stored messages were cleared — append instead
                conversation.messages.push(updatedMessage);
              }

              conversation.updatedAt = new Date().toISOString();

              yield* storage.set(key, JSON.stringify(conversation), {
                ttlSeconds: CONVERSATION_TTL_SECONDS,
              });

              yield* Effect.logDebug(
                "Continuation message persisted (replaced last message)",
                {
                  conversationId,
                  messageId: updatedMessage.id,
                },
              );

              return;
            }

            // ── New messages: append to storage ────────────────────────────
            // slice(-0) returns the entire array, so we must check for <= 0
            if (newMessagesCount <= 0) {
              return;
            }

            const newMessages = dehydrated.slice(-newMessagesCount);

            // On early abort, the last message may have no parts yet — drop it
            if (wasAborted) {
              const lastMessage = newMessages[newMessages.length - 1];
              if (lastMessage && lastMessage.parts.length === 0) {
                newMessages.pop();
                if (newMessages.length === 0) {
                  return;
                }
              }
            }

            // Validate assistant messages for injection patterns before persisting
            // This prevents successful jailbreaks from poisoning conversation history
            for (const msg of newMessages) {
              if (msg.role === "assistant") {
                const text = getMessageText(msg);
                if (hasInjectionPattern(text)) {
                  yield* Effect.logWarning(
                    "Compromised AI response detected, skipping persistence",
                    { conversationId, messageId: msg.id },
                  );
                  return;
                }
              }
            }

            // Append new messages to storage
            const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
            const result = yield* storage.get(key);

            if (result === null) {
              return yield* new NotFoundError({
                resource: "Conversation",
                id: conversationId,
              });
            }

            const conversation = yield* parseConversationSchema(
              result,
              conversationId,
            );

            conversation.messages = [...conversation.messages, ...newMessages];
            conversation.updatedAt = new Date().toISOString();

            yield* storage.set(key, JSON.stringify(conversation), {
              ttlSeconds: CONVERSATION_TTL_SECONDS,
            });

            yield* Effect.logDebug("Messages persisted after streaming", {
              conversationId,
              newMessagesCount: newMessages.length,
            });
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("conversation.persistStreamResult", {
              attributes: { conversationId },
            }),
          ),

        /**
         * Get a conversation by ID.
         *
         * @param conversationId - Conversation to retrieve
         * @returns Effect yielding the conversation
         */
        get: (
          conversationId: string,
        ): Effect.Effect<
          StoredConversation,
          StorageError | NotFoundError | GuardrailError
        > =>
          Effect.gen(function* () {
            const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
            const result = yield* storage.get(key);

            if (result === null) {
              return yield* new NotFoundError({
                resource: "Conversation",
                id: conversationId,
              });
            }

            // Use full validation for read operations (messages may be sent to AI)
            return yield* parseAndValidateConversation(result, conversationId);
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("conversation.get", {
              attributes: { conversationId },
            }),
          ),

        /**
         * Check if a conversation exists.
         *
         * @param conversationId - Conversation ID to check
         * @returns Effect yielding true if conversation exists, false otherwise
         */
        exists: (
          conversationId: string,
        ): Effect.Effect<boolean, StorageError> =>
          Effect.gen(function* () {
            const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
            const result = yield* storage.get(key);
            return result !== null;
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("conversation.exists", {
              attributes: { conversationId },
            }),
          ),

        /**
         * Update the last citation index for a conversation.
         * Used for RAG optimization to avoid O(n) message scans.
         *
         * @param conversationId - Conversation to update
         * @param lastCitationIndex - New citation index value
         */
        updateCitationIndex: (
          conversationId: string,
          lastCitationIndex: number,
        ): Effect.Effect<void, StorageError | NotFoundError | GuardrailError> =>
          Effect.gen(function* () {
            const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
            const result = yield* storage.get(key);

            if (result === null) {
              return yield* new NotFoundError({
                resource: "Conversation",
                id: conversationId,
              });
            }

            const conversation = yield* parseConversationSchema(
              result,
              conversationId,
            );
            conversation.lastCitationIndex = lastCitationIndex;
            conversation.updatedAt = new Date().toISOString();

            yield* storage.set(key, JSON.stringify(conversation), {
              ttlSeconds: CONVERSATION_TTL_SECONDS,
            });
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("conversation.updateCitationIndex", {
              attributes: { conversationId },
            }),
          ),

        /**
         * Replace all messages in a conversation (used for persisting truncated state).
         *
         * When context budget truncation occurs, this method saves the truncated
         * messages back to storage so subsequent requests use the trimmed history
         * instead of reloading the full untrimmed history.
         *
         * @param conversationId - Conversation to update
         * @param messages - New message array to replace existing messages
         * @param lastCitationIndex - Optional updated citation index
         */
        replaceMessages: (
          conversationId: string,
          messages: FormSurfUIMessage[],
          lastCitationIndex?: number,
        ): Effect.Effect<void, StorageError | NotFoundError | GuardrailError> =>
          Effect.gen(function* () {
            const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
            const result = yield* storage.get(key);

            if (result === null) {
              return yield* new NotFoundError({
                resource: "Conversation",
                id: conversationId,
              });
            }

            const conversation = yield* parseConversationSchema(
              result,
              conversationId,
            );

            // Dehydrate: tagged TextParts → FileParts for lean Valkey storage
            conversation.messages = hydration.dehydrate(messages);
            conversation.updatedAt = new Date().toISOString();

            // Update citation index if provided
            if (lastCitationIndex !== undefined) {
              conversation.lastCitationIndex = lastCitationIndex;
            }

            // Save updated conversation (refresh TTL)
            yield* storage.set(key, JSON.stringify(conversation), {
              ttlSeconds: CONVERSATION_TTL_SECONDS,
            });

            yield* Effect.logDebug("Replaced conversation messages", {
              id: conversationId,
              totalMessages: conversation.messages.length,
            });
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("conversation.replaceMessages", {
              attributes: { conversationId },
            }),
          ),

        /**
         * Hydrate a single message's text-extractable FileParts into tagged TextParts.
         *
         * Used for incoming client messages that aren't loaded from storage but still
         * need hydration before entering the AI pipeline (merge, budget, streamText).
         *
         * @param message - Single message to hydrate
         * @param conversationId - For file-conversation binding validation
         * @returns The hydrated message
         */
        hydrateMessage: (
          message: FormSurfUIMessage,
          conversationId: string,
        ): Effect.Effect<FormSurfUIMessage> =>
          hydration.hydrateMessage(message, conversationId).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("conversation.hydrateMessage", {
              attributes: { conversationId, messageId: message.id },
            }),
          ),

        /**
         * Handle an incoming client message: merge it with stored history and
         * persist it, returning the merged view for the model.
         *
         * The client sends exactly one message per turn. It has two shapes:
         * - **Tool continuation** — an assistant message carrying tool outputs.
         *   It merges into the matching stored assistant message in place (so
         *   the tool-call and its output live on one message), and the merged
         *   history is persisted.
         * - **New message** — a user turn (or an assistant text turn). It is
         *   genuinely new, so it is appended to storage.
         *
         * Persisting the incoming message here is what closes a prior hole: the
         * route used to persist only when a merge occurred, so plain user turns
         * never reached storage and later turns had no user history to send.
         *
         * @param conversationId - Conversation to update
         * @param stored - Validated history from loadOrCreate (hydrated)
         * @param incoming - The hydrated, guardrail-validated client message
         * @returns The MergeResult; `.messages` is the model input for this turn
         */
        mergeIncoming: (
          conversationId: string,
          stored: ValidatedMessages,
          incoming: FormSurfUIMessage,
        ): Effect.Effect<
          MergeResult,
          StorageError | NotFoundError | GuardrailError
        > =>
          Effect.gen(function* () {
            const merge = mergeToolOutputs(stored, incoming);

            if (merge.mergedMessage !== null) {
              // Tool continuation: a stored assistant message gained tool
              // outputs. Persist the whole merged set (the message updated
              // in place — appending would duplicate the tool-call ID).
              yield* service.replaceMessages(
                conversationId,
                merge.messages.messages,
              );
            } else {
              // Genuinely new message — append it. Storage now ends at exactly
              // merge.messages, matching the model input for this turn.
              yield* service.appendMessages(conversationId, [incoming]);
            }

            return merge;
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("conversation.mergeIncoming", {
              attributes: { conversationId },
            }),
          ),
      };

      return service;
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(AttachmentHydrationService.layer),
  );
}
