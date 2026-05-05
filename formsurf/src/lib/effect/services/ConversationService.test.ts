/**
 * Unit tests for ConversationService.
 */

import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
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
});
