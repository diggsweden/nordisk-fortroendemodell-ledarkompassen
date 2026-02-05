/**
 * Conversation storage service for server-side message management.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 *
 * This service handles:
 * - Server-side conversation storage in Valkey
 * - State hash generation and validation
 * - Message append operations
 * - Context integrity verification
 *
 * The actual storage backend (Valkey or in-memory) is injected via
 * the StorageBackend dependency.
 */

import type { UIMessage } from "ai";
import { Effect } from "effect";

import { hasInjectionPattern } from "@/lib/ai/guardrails";
import { StoredConversationSchema } from "@/lib/schemas/conversation";

import {
  GuardrailError,
  NotFoundError,
  StateConflictError,
  type StorageError,
} from "../errors";
import { StorageBackend, type StorageBackendService } from "./StorageBackend";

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
 */
export type StoredConversation = {
  /** Unique conversation identifier */
  conversationId: string;
  /** Form this conversation belongs to */
  formId: string;
  /** Server-verified message history */
  messages: UIMessage[];
  /** SHA-256 hash of serialized messages for integrity validation */
  stateHash: string;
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
  /** The conversation (new or existing) */
  conversation: StoredConversation;
  /** Whether this is a newly created conversation */
  isNew: boolean;
};

// =============================================================================
// Validation Utilities
// =============================================================================

/**
 * Extract text content from a message for validation.
 */
function getMessageText(message: UIMessage): string {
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
 */
function parseConversationSchema(
  jsonString: string,
): Effect.Effect<StoredConversation, GuardrailError> {
  return Effect.gen(function* () {
    const parseResult = StoredConversationSchema.safeParse(
      JSON.parse(jsonString),
    );

    if (!parseResult.success) {
      console.warn(
        "[ConversationService] Schema validation failed:",
        parseResult.error.issues,
      );
      return yield* new GuardrailError({
        type: "storage",
        guardrail: "schema",
        message: `Stored conversation failed schema validation: ${parseResult.error.issues[0]?.message ?? "unknown error"}`,
      });
    }

    return parseResult.data as StoredConversation;
  });
}

/**
 * Parse and validate stored conversation JSON.
 * Returns Effect that fails with GuardrailError if:
 * - JSON fails Zod schema validation
 * - Any user message contains injection patterns
 *
 * Use this for read operations where messages will be sent to the AI.
 */
function parseAndValidateConversation(
  jsonString: string,
): Effect.Effect<StoredConversation, GuardrailError> {
  return Effect.gen(function* () {
    const conversation = yield* parseConversationSchema(jsonString);

    // Re-validate user messages for injection patterns
    // This defends against storage poisoning attacks
    for (const message of conversation.messages) {
      if (message.role === "user") {
        const text = getMessageText(message);
        if (hasInjectionPattern(text)) {
          console.warn(
            "[ConversationService] Poisoned message detected in storage:",
            {
              conversationId: conversation.conversationId,
              messageId: message.id,
            },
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
// Hash Utilities
// =============================================================================

/**
 * Compute SHA-256 hash of message array for state validation.
 */
async function computeStateHash(messages: UIMessage[]): Promise<string> {
  const serialized = JSON.stringify(
    messages.map((m) => ({
      id: m.id,
      role: m.role,
      parts: m.parts,
    })),
  );

  const encoder = new TextEncoder();
  const data = encoder.encode(serialized);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

// =============================================================================
// Service Implementation
// =============================================================================

/**
 * Create the ConversationService implementation.
 */
const makeService = (storage: StorageBackendService) => ({
  /**
   * Load an existing conversation or create a new one.
   *
   * @param conversationId - Optional existing conversation ID
   * @param formId - Form identifier
   * @param clientStateHash - Optional client-provided state hash for validation
   * @returns Effect yielding the conversation and whether it's new
   */
  loadOrCreate: (
    conversationId: string | undefined,
    formId: string,
    clientStateHash?: string,
  ): Effect.Effect<
    LoadOrCreateResult,
    StorageError | StateConflictError | GuardrailError
  > =>
    Effect.gen(function* () {
      // If no conversation ID, create new
      if (!conversationId) {
        const newId = crypto.randomUUID();
        const now = new Date().toISOString();
        const emptyHash = yield* Effect.promise(() => computeStateHash([]));

        const conversation: StoredConversation = {
          conversationId: newId,
          formId,
          messages: [],
          stateHash: emptyHash,
          lastCitationIndex: -1,
          createdAt: now,
          updatedAt: now,
        };

        const key = `${CONVERSATION_KEY_PREFIX}${newId}`;
        yield* storage.set(key, JSON.stringify(conversation), {
          ttlSeconds: CONVERSATION_TTL_SECONDS,
        });

        console.log(
          "[ConversationService.loadOrCreate] Created new conversation:",
          newId,
        );

        return { conversation, isNew: true };
      }

      // Load existing conversation
      const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
      const result = yield* storage.get(key);

      if (result === null) {
        // Conversation expired or not found - create new with same ID
        const now = new Date().toISOString();
        const emptyHash = yield* Effect.promise(() => computeStateHash([]));

        const conversation: StoredConversation = {
          conversationId,
          formId,
          messages: [],
          stateHash: emptyHash,
          lastCitationIndex: -1,
          createdAt: now,
          updatedAt: now,
        };

        yield* storage.set(key, JSON.stringify(conversation), {
          ttlSeconds: CONVERSATION_TTL_SECONDS,
        });

        console.log(
          "[ConversationService.loadOrCreate] Conversation expired, created new:",
          conversationId,
        );

        return { conversation, isNew: true };
      }

      // Parse and validate stored conversation (schema + injection re-validation)
      const conversation = yield* parseAndValidateConversation(result);

      // Validate state hash if provided
      if (clientStateHash && clientStateHash !== conversation.stateHash) {
        console.warn(
          "[ConversationService.loadOrCreate] State hash mismatch:",
          {
            expected: conversation.stateHash.slice(0, 16),
            received: clientStateHash.slice(0, 16),
          },
        );

        return yield* new StateConflictError({
          expected: conversation.stateHash,
          received: clientStateHash,
          conversationId,
        });
      }

      console.log("[ConversationService.loadOrCreate] Loaded conversation:", {
        id: conversationId,
        messageCount: conversation.messages.length,
      });

      return { conversation, isNew: false };
    }),

  /**
   * Append new messages to a conversation and update state hash.
   *
   * @param conversationId - Conversation to update
   * @param newMessages - Messages to append
   * @param lastCitationIndex - Optional updated citation index
   * @returns Effect yielding the new state hash
   */
  appendMessages: (
    conversationId: string,
    newMessages: UIMessage[],
    lastCitationIndex?: number,
  ): Effect.Effect<string, StorageError | NotFoundError | GuardrailError> =>
    Effect.gen(function* () {
      const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
      const result = yield* storage.get(key);

      if (result === null) {
        return yield* new NotFoundError({
          resource: "Conversation",
          id: conversationId,
        });
      }

      const conversation = yield* parseConversationSchema(result);

      // Append new messages
      conversation.messages = [...conversation.messages, ...newMessages];
      conversation.updatedAt = new Date().toISOString();

      // Update citation index if provided
      if (lastCitationIndex !== undefined) {
        conversation.lastCitationIndex = lastCitationIndex;
      }

      // Compute new state hash
      conversation.stateHash = yield* Effect.promise(() =>
        computeStateHash(conversation.messages),
      );

      // Save updated conversation (refresh TTL)
      yield* storage.set(key, JSON.stringify(conversation), {
        ttlSeconds: CONVERSATION_TTL_SECONDS,
      });

      console.log(
        "[ConversationService.appendMessages] Updated conversation:",
        {
          id: conversationId,
          totalMessages: conversation.messages.length,
          newHash: conversation.stateHash.slice(0, 16),
        },
      );

      return conversation.stateHash;
    }),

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
      return yield* parseAndValidateConversation(result);
    }),

  /**
   * Validate that a client-provided state hash matches the server state.
   *
   * @param conversationId - Conversation to validate
   * @param clientStateHash - Hash provided by client
   * @returns Effect that succeeds if valid, fails with StateConflictError if not
   */
  validateStateHash: (
    conversationId: string,
    clientStateHash: string,
  ): Effect.Effect<
    void,
    StorageError | NotFoundError | StateConflictError | GuardrailError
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

      // Schema validation only - we're just checking hash, not loading for AI use
      const conversation = yield* parseConversationSchema(result);

      if (clientStateHash !== conversation.stateHash) {
        return yield* new StateConflictError({
          expected: conversation.stateHash,
          received: clientStateHash,
          conversationId,
        });
      }
    }),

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

      const conversation = yield* parseConversationSchema(result);
      conversation.lastCitationIndex = lastCitationIndex;
      conversation.updatedAt = new Date().toISOString();

      yield* storage.set(key, JSON.stringify(conversation), {
        ttlSeconds: CONVERSATION_TTL_SECONDS,
      });
    }),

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
   * @returns Effect yielding the new state hash
   */
  replaceMessages: (
    conversationId: string,
    messages: UIMessage[],
    lastCitationIndex?: number,
  ): Effect.Effect<string, StorageError | NotFoundError | GuardrailError> =>
    Effect.gen(function* () {
      const key = `${CONVERSATION_KEY_PREFIX}${conversationId}`;
      const result = yield* storage.get(key);

      if (result === null) {
        return yield* new NotFoundError({
          resource: "Conversation",
          id: conversationId,
        });
      }

      const conversation = yield* parseConversationSchema(result);

      // Replace messages entirely
      conversation.messages = messages;
      conversation.updatedAt = new Date().toISOString();

      // Update citation index if provided
      if (lastCitationIndex !== undefined) {
        conversation.lastCitationIndex = lastCitationIndex;
      }

      // Compute new state hash
      conversation.stateHash = yield* Effect.promise(() =>
        computeStateHash(conversation.messages),
      );

      // Save updated conversation (refresh TTL)
      yield* storage.set(key, JSON.stringify(conversation), {
        ttlSeconds: CONVERSATION_TTL_SECONDS,
      });

      console.log(
        "[ConversationService.replaceMessages] Replaced conversation messages:",
        {
          id: conversationId,
          totalMessages: conversation.messages.length,
          newHash: conversation.stateHash.slice(0, 16),
        },
      );

      return conversation.stateHash;
    }),
});

// =============================================================================
// Conversation Service
// =============================================================================

/**
 * Service for storing and managing conversation state server-side.
 *
 * Provides:
 * - Server-side conversation storage
 * - State hash validation for integrity
 * - Message append operations
 * - Citation index tracking for RAG optimization
 *
 * @example
 * ```typescript
 * const { conversation, isNew } = yield* ConversationService.loadOrCreate(
 *   body.conversationId,
 *   body.formId,
 *   body.stateHash
 * );
 *
 * // After AI response
 * const newHash = yield* ConversationService.appendMessages(
 *   conversation.conversationId,
 *   [...userMessage, ...assistantResponse]
 * );
 * ```
 */
export class ConversationService extends Effect.Service<ConversationService>()(
  "ConversationService",
  {
    accessors: true,
    effect: Effect.gen(function* () {
      const storage = yield* StorageBackend;
      return makeService(storage);
    }),
  },
) {}
