/**
 * Unit tests for ConversationService.
 */

import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import type { FormSurfUIMessage } from "../../ai/types";
import { ConversationService } from "./ConversationService";
import { StorageBackend, type StorageBackendService } from "./StorageBackend";

/**
 * Create an in-memory storage backend for testing.
 */
function createTestStorage(): StorageBackendService & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    store,
    get: (key: string) => Effect.succeed(store.get(key) ?? null),
    set: (key: string, value: string) => {
      store.set(key, value);
      return Effect.void;
    },
    delete: (key: string) => {
      store.delete(key);
      return Effect.void;
    },
  };
}

/**
 * Create test layer with in-memory storage.
 * ConversationService.Default carries its own dependencies
 * (AttachmentHydrationService, FileStorageService); we only
 * override StorageBackend to use the in-memory test store.
 */
function createTestLayer(storage: StorageBackendService) {
  const StorageLayer = Layer.succeed(StorageBackend, storage);
  return ConversationService.Default.pipe(Layer.provide(StorageLayer));
}

describe("ConversationService", () => {
  describe("loadOrCreate", () => {
    it("creates a new conversation when none exists", async () => {
      const storage = createTestStorage();
      const layer = createTestLayer(storage);

      const program = Effect.gen(function* () {
        const service = yield* ConversationService;
        const result = yield* service.loadOrCreate("test-id", "test-form");
        return result;
      });

      const result = await Effect.runPromise(
        program.pipe(Effect.provide(layer)),
      );

      expect(result.id).toBe("test-id");
      expect(result.isNew).toBe(true);
      expect(result.conversation.messages).toEqual([]);
      expect(result.conversation.formId).toBe("test-form");
    });

    it("loads existing conversation with empty messages without validation error", async () => {
      const storage = createTestStorage();
      const layer = createTestLayer(storage);

      // Pre-populate storage with a conversation that has empty messages
      const existingConversation = {
        formId: "test-form",
        messages: [],
        lastCitationIndex: -1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      storage.store.set(
        "conversation:test-id",
        JSON.stringify(existingConversation),
      );

      const program = Effect.gen(function* () {
        const service = yield* ConversationService;
        const result = yield* service.loadOrCreate("test-id", "test-form");
        return result;
      });

      const result = await Effect.runPromise(
        program.pipe(Effect.provide(layer)),
      );

      expect(result.id).toBe("test-id");
      expect(result.isNew).toBe(false);
      expect(result.conversation.messages).toEqual([]);
    });

    it("loads existing conversation with messages", async () => {
      const storage = createTestStorage();
      const layer = createTestLayer(storage);

      const existingConversation = {
        formId: "test-form",
        messages: [
          {
            id: "msg-1",
            role: "user",
            parts: [{ type: "text", text: "Hello" }],
          },
          {
            id: "msg-2",
            role: "assistant",
            parts: [{ type: "text", text: "Hi there!" }],
          },
        ],
        lastCitationIndex: -1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      storage.store.set(
        "conversation:test-id",
        JSON.stringify(existingConversation),
      );

      const program = Effect.gen(function* () {
        const service = yield* ConversationService;
        const result = yield* service.loadOrCreate("test-id", "test-form");
        return result;
      });

      const result = await Effect.runPromise(
        program.pipe(Effect.provide(layer)),
      );

      expect(result.id).toBe("test-id");
      expect(result.isNew).toBe(false);
      expect(result.conversation.messages).toHaveLength(2);
    });
  });

  describe("appendMessages", () => {
    it("appends messages to existing conversation", async () => {
      const storage = createTestStorage();
      const layer = createTestLayer(storage);

      const program = Effect.gen(function* () {
        const service = yield* ConversationService;

        // Create conversation
        yield* service.loadOrCreate("test-id", "test-form");

        // Append messages
        yield* service.appendMessages("test-id", [
          {
            id: "msg-1",
            role: "user",
            parts: [{ type: "text", text: "Hello" }],
          },
        ]);

        // Load again to verify
        const result = yield* service.loadOrCreate("test-id", "test-form");
        return result;
      });

      const result = await Effect.runPromise(
        program.pipe(Effect.provide(layer)),
      );

      expect(result.conversation.messages).toHaveLength(1);
      expect(result.conversation.messages[0].id).toBe("msg-1");
    });
  });

  describe("replaceMessages", () => {
    it("replaces all messages in conversation", async () => {
      const storage = createTestStorage();
      const layer = createTestLayer(storage);

      const program = Effect.gen(function* () {
        const service = yield* ConversationService;

        // Create conversation with initial messages
        yield* service.loadOrCreate("test-id", "test-form");
        yield* service.appendMessages("test-id", [
          {
            id: "msg-1",
            role: "user",
            parts: [{ type: "text", text: "Hello" }],
          },
          {
            id: "msg-2",
            role: "assistant",
            parts: [{ type: "text", text: "Hi" }],
          },
        ]);

        // Replace with different messages
        yield* service.replaceMessages("test-id", [
          {
            id: "msg-3",
            role: "user",
            parts: [{ type: "text", text: "New message" }],
          },
        ]);

        // Load to verify
        const result = yield* service.loadOrCreate("test-id", "test-form");
        return result;
      });

      const result = await Effect.runPromise(
        program.pipe(Effect.provide(layer)),
      );

      expect(result.conversation.messages).toHaveLength(1);
      expect(result.conversation.messages[0].id).toBe("msg-3");
    });
  });

  // ==========================================================================
  // mergeIncoming — the service method that owns incoming-message persistence.
  // The client sends one message per turn (a user turn, or an assistant tool
  // continuation). These tests pin the behaviour that closes the prior hole:
  // every incoming message must reach storage so later turns keep their
  // history. No real LLM — the "generated" assistant reply is supplied
  // directly (that's what onFinish hands persistStreamResult).
  // ==========================================================================
  describe("mergeIncoming", () => {
    const userMsg = (id: string, text: string): FormSurfUIMessage => ({
      id,
      role: "user",
      parts: [{ type: "text", text }],
    });
    const assistantMsg = (id: string, text: string): FormSurfUIMessage => ({
      id,
      role: "assistant",
      parts: [{ type: "text", text }],
    });
    const assistantToolCall = (
      id: string,
      toolCallId: string,
    ): FormSurfUIMessage => ({
      id,
      role: "assistant",
      parts: [
        {
          type: "tool-editFields",
          toolCallId,
          state: "input-available",
          input: { edits: [] },
        },
      ],
    });
    const assistantToolResult = (
      id: string,
      toolCallId: string,
    ): FormSurfUIMessage => ({
      id,
      role: "assistant",
      parts: [
        {
          type: "tool-editFields",
          toolCallId,
          state: "output-available",
          input: { edits: [] },
          output: { results: [], currentPage: 1 },
        },
      ],
    });

    /** Seed storage to look like an existing conversation. */
    const seed = (
      storage: ReturnType<typeof createTestStorage>,
      id: string,
      messages: FormSurfUIMessage[],
    ) =>
      storage.store.set(
        `conversation:${id}`,
        JSON.stringify({
          formId: "form",
          messages,
          lastCitationIndex: -1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }),
      );

    it("persists a new user message on a fresh conversation", async () => {
      const storage = createTestStorage();
      const layer = createTestLayer(storage);

      const program = Effect.gen(function* () {
        const svc = yield* ConversationService;
        const { validatedMessages } = yield* svc.loadOrCreate("c1", "form");
        yield* svc.mergeIncoming(
          "c1",
          validatedMessages,
          userMsg("u1", "Fill in fake data"),
        );
        const reloaded = yield* svc.loadOrCreate("c1", "form");
        return reloaded.conversation.messages.map((m) => m.role);
      });

      const roles = await Effect.runPromise(
        program.pipe(Effect.provide(layer)),
      );

      // The incoming user message reaches storage — the fixed hole.
      expect(roles).toEqual(["user"]);
    });

    it("appends a follow-up user turn after an assistant reply", async () => {
      const storage = createTestStorage();
      const layer = createTestLayer(storage);
      seed(storage, "c2", [assistantMsg("a1", "Done.")]);

      const program = Effect.gen(function* () {
        const svc = yield* ConversationService;
        const { validatedMessages } = yield* svc.loadOrCreate("c2", "form");
        yield* svc.mergeIncoming(
          "c2",
          validatedMessages,
          userMsg("u2", "Second question"),
        );
        const reloaded = yield* svc.loadOrCreate("c2", "form");
        return reloaded.conversation.messages.map((m) => m.role);
      });

      const roles = await Effect.runPromise(
        program.pipe(Effect.provide(layer)),
      );

      // Prior assistant reply is kept; the new user turn is stored after it.
      expect(roles).toEqual(["assistant", "user"]);
    });

    it("merges a tool continuation into the stored assistant message in place", async () => {
      const storage = createTestStorage();
      const layer = createTestLayer(storage);
      // Store holds the assistant tool-call awaiting its client-side output.
      seed(storage, "c3", [assistantToolCall("a1", "tc1")]);

      const program = Effect.gen(function* () {
        const svc = yield* ConversationService;
        const { validatedMessages } = yield* svc.loadOrCreate("c3", "form");
        const merge = yield* svc.mergeIncoming(
          "c3",
          validatedMessages,
          assistantToolResult("a1", "tc1"),
        );
        const reloaded = yield* svc.loadOrCreate("c3", "form");
        return { merge, messages: reloaded.conversation.messages };
      });

      const { merge, messages } = await Effect.runPromise(
        program.pipe(Effect.provide(layer)),
      );

      // Merged in place — one assistant message, now carrying the output.
      expect(merge.mergedMessage).not.toBeNull();
      expect(messages).toHaveLength(1);
      expect(messages[0].role).toBe("assistant");
      expect(messages[0].parts[0]).toMatchObject({
        type: "tool-editFields",
        state: "output-available",
      });
    });

    // The full-turn round-trip (mergeIncoming + streamed reply + onFinish) is
    // covered end-to-end in route.test.ts against the real handleChat, so it
    // isn't re-sequenced here — that reconstruction was the fragile part.
  });
});
