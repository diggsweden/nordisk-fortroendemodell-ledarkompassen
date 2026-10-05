import type { LanguageModel } from "ai";
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { AIProvider } from "./AIProvider";
import { AIProviderConfig } from "./AIProviderConfig";
import { GenerationService } from "./GenerationService";

/**
 * A model whose call never settles — a provider that accepted the request and
 * then went quiet, which is what a stalled analysis looks like in production.
 */
const stalling: LanguageModel = {
  specificationVersion: "v3",
  provider: "test",
  modelId: "stalling",
  supportedUrls: {},
  doGenerate: () =>
    new Promise(() => {
      /* never settles */
    }),
  doStream: () =>
    new Promise(() => {
      /* never settles */
    }),
} as unknown as LanguageModel;

const testLayer = GenerationService.layerWithoutDependencies.pipe(
  Layer.provide(
    Layer.mergeAll(
      Layer.succeed(AIProvider, {
        languageModel: stalling,
        modelId: "stalling",
      }),
      Layer.succeed(AIProviderConfig, { providerName: "mistral" }),
    ),
  ),
);

describe("GenerationService.generateObject", () => {
  it("gives up on a provider call that never answers", async () => {
    const program = Effect.gen(function* () {
      const generation = yield* GenerationService;
      return yield* generation.generateObject({
        schema: z.object({ ok: z.boolean() }),
        prompt: "x",
        timeout: "30 millis",
      });
    }).pipe(Effect.provide(testLayer), Effect.result);

    const result = await Effect.runPromise(program);
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("AIError");
      expect(result.failure.message).toMatch(/timed out|timeout/i);
    }
  }, 20_000);
});

/** A model that answers, but with text no schema can parse. */
const babbling: LanguageModel = {
  specificationVersion: "v3",
  provider: "test",
  modelId: "babbling",
  supportedUrls: {},
  doGenerate: async () => ({
    // Valid JSON, wrong shape: the SDK resolves and the schema check happens
    // when `output` is read.
    content: [{ type: "text", text: '{"nope": 1}' }],
    finishReason: "stop",
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    warnings: [],
  }),
} as unknown as LanguageModel;

const layerFor = (model: LanguageModel) =>
  GenerationService.layerWithoutDependencies.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(AIProvider, { languageModel: model, modelId: "test" }),
        Layer.succeed(AIProviderConfig, { providerName: "mistral" }),
      ),
    ),
  );

describe("GenerationService.generateObject — an unparseable answer", () => {
  it("fails as a retryable AIError instead of a defect", async () => {
    const program = Effect.gen(function* () {
      const generation = yield* GenerationService;
      return yield* generation.generateObject({
        schema: z.object({ ok: z.boolean() }),
        prompt: "x",
      });
    }).pipe(Effect.provide(layerFor(babbling)), Effect.result);

    const result = await Effect.runPromise(program);
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("AIError");
      expect(result.failure.retryable).toBe(true);
    }
  }, 30_000);
});
