/**
 * Integration tests for GenerationService.
 *
 * Requires MISTRAL_API_KEY or OPENAI_API_KEY in environment.
 * These are Tier 2 tests — run on-demand, not on every PR.
 */
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { AIProviderConfigLayer } from "@/lib/effect/services/AIProviderConfig";
import { GenerationService } from "@/lib/effect/services/GenerationService";

const HAS_API_KEY =
  !!process.env.MISTRAL_API_KEY || !!process.env.OPENAI_API_KEY;

describe.skipIf(!HAS_API_KEY)("GenerationService integration", () => {
  const testLayer = GenerationService.Default.pipe(
    Layer.provide(AIProviderConfigLayer),
  );

  it("generateObject produces valid structured output", async () => {
    const testSchema = z.object({
      name: z.string().describe("A fruit name"),
      color: z.string().describe("The fruit's primary color"),
      tasty: z
        .boolean()
        .describe("Whether the fruit is generally considered tasty"),
    });

    const program = Effect.gen(function* () {
      const generation = yield* GenerationService;
      const result = yield* generation.generateObject({
        schema: testSchema,
        prompt: "Describe an apple.",
      });

      expect(result.name).toBeTruthy();
      expect(result.color).toBeTruthy();
      expect(typeof result.tasty).toBe("boolean");
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  }, 30_000);

  it("generateText returns a text response", async () => {
    const program = Effect.gen(function* () {
      const generation = yield* GenerationService;
      const result = yield* generation.generateText({
        prompt: "Say hello in one word.",
        maxSteps: 1,
      });

      expect(result.text).toBeTruthy();
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  }, 30_000);
});
