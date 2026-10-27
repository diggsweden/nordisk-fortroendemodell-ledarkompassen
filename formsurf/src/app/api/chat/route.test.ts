/**
 * Route-level tests for POST /api/chat's `handleChat`.
 *
 * These drive the *whole* turn — guardrails → loadOrCreate → mergeIncoming →
 * budget → streamText → onFinish persistence — against a mocked language model
 * (MockLanguageModelV4) and an in-memory storage backend, then assert what
 * actually landed in storage. Nothing about the persistence sequence is
 * re-implemented here (that was the flaw in reconstructing it inside the test):
 * the real route logic runs, so if handleChat's wiring changes, these tests
 * move with it.
 *
 * The AI is mocked at the *model* seam (AIProvider), not at AIService, so the
 * real streamText/toUIMessageStreamResponse/onFinish path executes.
 */

import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { type LanguageModel, tool } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { type Context, Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import { GuardrailError } from "@/lib/effect/errors";
import { AIProvider } from "@/lib/effect/services/AIProvider";
import { AIProviderConfig } from "@/lib/effect/services/AIProviderConfig";
import { AIService } from "@/lib/effect/services/AIService";
import { ContextBudgetService } from "@/lib/effect/services/ContextBudgetService";
import { ConversationService } from "@/lib/effect/services/ConversationService";
import { FileStorageService } from "@/lib/effect/services/FileStorageService";
import { FormService } from "@/lib/effect/services/FormService";
import { GuardrailsService } from "@/lib/effect/services/GuardrailsService";
import {
  StorageBackend,
  type StorageBackendService,
} from "@/lib/effect/services/StorageBackend";
import {
  ToolRegistry,
  type ToolRegistryService,
} from "@/lib/effect/services/ToolRegistry";
import { type ChatRequest, handleChat } from "./route";

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

function createTestStorage(): StorageBackendService & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    store,
    get: (key) => Effect.succeed(store.get(key) ?? null),
    set: (key, value) => {
      store.set(key, value);
      return Effect.void;
    },
    delete: (key) => {
      store.delete(key);
      return Effect.void;
    },
  };
}

const USAGE = {
  inputTokens: {
    total: 1,
    noCache: 1,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
} as const;

const streamOf = (parts: LanguageModelV4StreamPart[]) => ({
  stream: convertArrayToReadableStream<LanguageModelV4StreamPart>(parts),
});

const textParts = (reply: string): LanguageModelV4StreamPart[] => [
  { type: "stream-start", warnings: [] },
  { type: "text-start", id: "t1" },
  { type: "text-delta", id: "t1", delta: reply },
  { type: "text-end", id: "t1" },
  {
    type: "finish",
    finishReason: { unified: "stop", raw: "stop" },
    usage: USAGE,
  },
];

/** A model that streams a single text reply, whatever it's asked. */
function textModel(reply: string): LanguageModel {
  return new MockLanguageModelV4({
    modelId: "mock",
    doStream: streamOf(textParts(reply)),
  }) as unknown as LanguageModel;
}

/**
 * A model that calls the `editFields` client tool on the first turn, then —
 * once the prompt already carries the tool result — replies with text. The
 * prompt-based branch is robust to how many times the SDK invokes doStream.
 */
function toolThenTextModel(reply: string): LanguageModel {
  return new MockLanguageModelV4({
    modelId: "mock",
    doStream: async (options) => {
      const promptHasToolResult = options.prompt.some((m) => m.role === "tool");
      if (promptHasToolResult) return streamOf(textParts(reply));
      return streamOf([
        { type: "stream-start", warnings: [] },
        { type: "tool-input-start", id: "tc1", toolName: "editFields" },
        { type: "tool-input-delta", id: "tc1", delta: "{}" },
        { type: "tool-input-end", id: "tc1" },
        {
          type: "tool-call",
          toolCallId: "tc1",
          toolName: "editFields",
          input: "{}",
        },
        {
          type: "finish",
          finishReason: { unified: "tool-calls", raw: "tool-calls" },
          usage: USAGE,
        },
      ]);
    },
  }) as unknown as LanguageModel;
}

/**
 * A model that records every prompt it is sent — what would go over the wire
 * to Mistral — and replies with text.
 */
function capturingModel(reply: string): {
  model: LanguageModel;
  prompts: string[];
} {
  const prompts: string[] = [];
  const model = new MockLanguageModelV4({
    modelId: "mock",
    doStream: async (options) => {
      prompts.push(JSON.stringify(options.prompt));
      return streamOf(textParts(reply));
    },
  }) as unknown as LanguageModel;
  return { model, prompts };
}

/** A minimal client-side `editFields` tool (no execute) for the registry. */
const editFieldsTool = tool({
  description: "Suggest values for form fields",
  inputSchema: z.record(z.string(), z.unknown()),
});

/**
 * Guardrails stub. `block: true` makes `validate` reject with a GuardrailError
 * (the "flagged input" path); otherwise every check passes.
 */
function guardrailsStub(block: boolean) {
  return {
    getBlockedMessage: () => Effect.succeed("BLOCKED"),
    validate: () =>
      block
        ? Effect.fail(
            new GuardrailError({
              message: "blocked",
              type: "input",
              guardrail: "injection",
            }),
          )
        : Effect.void,
    validateMessages: () => Effect.void,
    validateFormData: <T>(data: T) => Effect.succeed(data),
  } as unknown as Context.Service.Shape<typeof GuardrailsService>;
}

function makeLayer(opts: {
  storage: StorageBackendService;
  model: LanguageModel;
  block?: boolean;
  tools?: Record<string, unknown>;
}) {
  const aiLayer = AIService.layerWithoutDependencies.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(AIProvider, {
          languageModel: opts.model,
          modelId: "mock",
        }),
        Layer.succeed(AIProviderConfig, { providerName: "mistral" }),
        // Stub registry — a real one would drag in the ChromaDB/embedding
        // chain. Tests pass just the tool(s) the mocked model actually calls.
        Layer.succeed(ToolRegistry, {
          tools: opts.tools ?? {},
        } as unknown as ToolRegistryService),
        FileStorageService.layer,
      ),
    ),
  );

  return Layer.mergeAll(
    Layer.succeed(GuardrailsService, guardrailsStub(opts.block ?? false)),
    ConversationService.layer.pipe(
      Layer.provide(Layer.succeed(StorageBackend, opts.storage)),
    ),
    FormService.layer,
    ContextBudgetService.layer,
    aiLayer,
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const userMsg = (id: string, text: string): FormSurfUIMessage => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});

const makeBody = (id: string, message: FormSurfUIMessage): ChatRequest => ({
  id,
  message,
  formId: "hcg-self-assessment",
  fieldState: {},
  locale: "en",
});

/** Read the persisted roles for a conversation from the in-memory store. */
function storedRoles(
  storage: StorageBackendService & { store: Map<string, string> },
  id: string,
): string[] {
  const raw = storage.store.get(`conversation:${id}`);
  if (!raw) return [];
  const parsed = JSON.parse(raw) as { messages: { role: string }[] };
  return parsed.messages.map((m) => m.role);
}

type StoredPart = { type: string; text?: string; state?: string };
type StoredMessage = { role: string; parts: StoredPart[] };

/** Read the full persisted messages for a conversation. */
function storedMessages(
  storage: StorageBackendService & { store: Map<string, string> },
  id: string,
): StoredMessage[] {
  const raw = storage.store.get(`conversation:${id}`);
  if (!raw) return [];
  return (JSON.parse(raw) as { messages: StoredMessage[] }).messages;
}

/** Poll until `predicate` holds or the timeout elapses (onFinish is async). */
async function waitFor(
  predicate: () => boolean,
  timeoutMs = 2000,
): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("waitFor: condition not met before timeout");
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("handleChat", () => {
  it("persists the user turn and the assistant reply (full round-trip)", async () => {
    const storage = createTestStorage();
    const layer = makeLayer({ storage, model: textModel("Done.") });
    const id = "route-turn-1";

    const response = await Effect.runPromise(
      handleChat(makeBody(id, userMsg("u1", "Fill in fake data"))).pipe(
        Effect.provide(layer),
      ),
    );
    // Drain the stream so onFinish fires, then wait for the async persist.
    await response.text();
    await waitFor(() => storedRoles(storage, id).includes("assistant"));

    // The exact bug this closes: the user message survives alongside the reply.
    expect(storedRoles(storage, id)).toEqual(["user", "assistant"]);
  });

  it("blocks a flagged first message, then recovers on a later turn", async () => {
    const storage = createTestStorage();
    const id = "route-blocked";

    // ── Turn 1: flagged. Guardrails reject the user content.
    const blocked = await Effect.runPromise(
      handleChat(makeBody(id, userMsg("u1", "malicious"))).pipe(
        Effect.provide(
          makeLayer({ storage, model: textModel("never"), block: true }),
        ),
      ),
    );
    const body = await blocked.text();

    // The user sees the blocked message and no message content is persisted.
    expect(body).toContain("BLOCKED");
    expect(storedRoles(storage, id)).toEqual([]);
    // loadOrCreate runs BEFORE the user-content guardrail, so the (empty)
    // conversation is still created in storage even though turn 1 was rejected.
    expect(storage.store.has(`conversation:${id}`)).toBe(true);
    expect(storedMessages(storage, id)).toEqual([]);

    // ── Turn 2: same conversation, now allowed. loadOrCreate loads the
    // existing *empty* conversation; the turn must append onto it cleanly.
    const ok = await Effect.runPromise(
      handleChat(makeBody(id, userMsg("u2", "a real question"))).pipe(
        Effect.provide(
          makeLayer({ storage, model: textModel("Recovered."), block: false }),
        ),
      ),
    );
    await ok.text();
    await waitFor(() => storedRoles(storage, id).includes("assistant"));

    // The empty conversation is populated with just this turn — the rejected
    // message never leaked in.
    expect(storedRoles(storage, id)).toEqual(["user", "assistant"]);
  });

  it("merges a tool continuation and keeps one assistant message (continuation branch)", async () => {
    const storage = createTestStorage();
    // One model instance across both turns: emits a tool-call first, then text.
    const layer = makeLayer({
      storage,
      model: toolThenTextModel("All set."),
      tools: { editFields: editFieldsTool },
    });
    const id = "route-tool-cont";

    // ── Turn A: user asks; model calls the editFields client tool and stops.
    const rA = await Effect.runPromise(
      handleChat(makeBody(id, userMsg("u1", "Fill some fields"))).pipe(
        Effect.provide(layer),
      ),
    );
    await rA.text();
    await waitFor(() => storedRoles(storage, id).length >= 2);

    // Stored: [user, assistant] where the assistant holds the tool-call awaiting
    // the client's output.
    expect(storedRoles(storage, id)).toEqual(["user", "assistant"]);
    expect(storedMessages(storage, id)[1].parts).toContainEqual(
      expect.objectContaining({
        type: "tool-editFields",
        state: "input-available",
      }),
    );

    // ── Turn B: the client returns the tool output on the same assistant
    // message (the continuation the transport re-sends).
    const continuation = {
      id: "a-cont",
      role: "assistant",
      parts: [
        {
          type: "tool-editFields",
          toolCallId: "tc1",
          state: "output-available",
          input: {},
          output: { results: [], currentPage: 1 },
        },
      ],
    } as unknown as FormSurfUIMessage;

    const rB = await Effect.runPromise(
      handleChat(makeBody(id, continuation)).pipe(Effect.provide(layer)),
    );
    await rB.text();
    await waitFor(() =>
      storedMessages(storage, id).some((m) =>
        m.parts.some((p) => p.type === "text" && p.text?.includes("All set.")),
      ),
    );

    // Still one assistant message: mergeIncoming merged the tool output in
    // place (replaceMessages), and the streamed text answer was folded into the
    // same message (persistStreamResult's isContinuation branch).
    expect(storedRoles(storage, id)).toEqual(["user", "assistant"]);
    const assistant = storedMessages(storage, id)[1];
    expect(assistant.parts).toContainEqual(
      expect.objectContaining({
        type: "tool-editFields",
        state: "output-available",
      }),
    );
    expect(assistant.parts).toContainEqual(
      expect.objectContaining({
        type: "text",
        text: expect.stringContaining("All set."),
      }),
    );
  });

  it("masks personal identifiers before they reach the model or storage", async () => {
    const storage = createTestStorage();
    const { model, prompts } = capturingModel("Noted.");
    const id = "route-pii";

    const response = await Effect.runPromise(
      handleChat({
        ...makeBody(
          id,
          userMsg("u1", "Jag heter Anna, 121212-1212, anna@example.se"),
        ),
        fieldState: { contactPerson: { value: "ring 070-123 45 67" } },
      }).pipe(Effect.provide(makeLayer({ storage, model }))),
    );
    await response.text();
    await waitFor(() => storedRoles(storage, id).includes("assistant"));

    const sent = prompts.join("\n");
    expect(sent).toContain("Jag heter Anna, [PERSONAL_ID], [EMAIL]");
    for (const original of [
      "121212-1212",
      "anna@example.se",
      "070-123 45 67",
    ]) {
      expect(sent).not.toContain(original);
      expect(storage.store.get(`conversation:${id}`)).not.toContain(original);
    }
  });

  it("masks identifiers in history stored before masking existed", async () => {
    const storage = createTestStorage();
    const id = "route-pii-legacy";
    const now = new Date().toISOString();
    storage.store.set(
      `conversation:${id}`,
      JSON.stringify({
        formId: "hcg-self-assessment",
        messages: [
          userMsg("u0", "Mejla anna@example.se"),
          {
            id: "a0",
            role: "assistant",
            parts: [{ type: "text", text: "Okej." }],
          },
        ],
        lastCitationIndex: 0,
        createdAt: now,
        updatedAt: now,
      }),
    );
    const { model, prompts } = capturingModel("Sure.");

    const response = await Effect.runPromise(
      handleChat(makeBody(id, userMsg("u1", "Och sedan?"))).pipe(
        Effect.provide(makeLayer({ storage, model })),
      ),
    );
    await response.text();

    expect(prompts.join("\n")).toContain("Mejla [EMAIL]");
    expect(prompts.join("\n")).not.toContain("anna@example.se");
  });
});
