/**
 * Integration tests for ConversationService.
 *
 * Tier 1: Requires Valkey (Docker).
 * Proves: create, load, persist, replace conversation flows work against real Valkey.
 */
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import { ConversationService } from "@/lib/effect/services/ConversationService";

import { checkValkey } from "../helpers/env";
import { StorageServicesLayer } from "../helpers/live-layer";

const valkeyAvailable = await checkValkey();

describe.skipIf(!valkeyAvailable)("ConversationService integration", () => {
  const layer = StorageServicesLayer;

  it("loadOrCreate creates a new conversation", async () => {
    const program = Effect.gen(function* () {
      const result = yield* ConversationService.use((service) =>
        service.loadOrCreate(undefined, "test-form"),
      );

      expect(result.isNew).toBe(true);
      expect(result.id).toBeTruthy();
      expect(result.conversation.formId).toBe("test-form");
      expect(result.conversation.messages).toHaveLength(0);
    });

    await Effect.runPromise(program.pipe(Effect.provide(layer)));
  });

  it("loadOrCreate returns existing conversation", async () => {
    const program = Effect.gen(function* () {
      // Create a new conversation
      const created = yield* ConversationService.use((service) =>
        service.loadOrCreate(undefined, "test-form"),
      );

      // Load by the returned id
      const loaded = yield* ConversationService.use((service) =>
        service.loadOrCreate(created.id, "test-form"),
      );

      expect(loaded.isNew).toBe(false);
      expect(loaded.id).toBe(created.id);
      expect(loaded.conversation.formId).toBe("test-form");
    });

    await Effect.runPromise(program.pipe(Effect.provide(layer)));
  });

  it("persistStreamResult stores and retrieves messages", async () => {
    const program = Effect.gen(function* () {
      const { id } = yield* ConversationService.use((service) =>
        service.loadOrCreate(undefined, "test-form"),
      );

      const userMessage: FormSurfUIMessage = {
        id: "msg-user-1",
        role: "user",
        parts: [{ type: "text", text: "Hello" }],
      };

      const assistantMessage: FormSurfUIMessage = {
        id: "msg-assistant-1",
        role: "assistant",
        parts: [{ type: "text", text: "Hi there!" }],
      };

      const completedMessages = [userMessage, assistantMessage];

      yield* ConversationService.use((service) =>
        service.persistStreamResult(
          id,
          completedMessages,
          0, // originalMessageCount
        ),
      );

      const stored = yield* ConversationService.use((service) =>
        service.get(id),
      );

      expect(stored.messages).toHaveLength(2);
      expect(stored.messages[0]?.role).toBe("user");
      expect(stored.messages[1]?.role).toBe("assistant");
    });

    await Effect.runPromise(program.pipe(Effect.provide(layer)));
  });

  it("exists returns false for unknown ID", async () => {
    const program = Effect.gen(function* () {
      const result = yield* ConversationService.use((service) =>
        service.exists("00000000-0000-0000-0000-000000000000"),
      );
      expect(result).toBe(false);
    });

    await Effect.runPromise(program.pipe(Effect.provide(layer)));
  });
});
