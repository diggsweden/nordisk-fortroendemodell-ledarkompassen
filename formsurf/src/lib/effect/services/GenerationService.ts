/**
 * Generation service for structured output and text generation.
 *
 * Provides composable primitives for AI generation with retry logic.
 * Used by form-owned analyze functions.
 *
 * Dependencies: AIProvider, AIProviderConfig
 */
import "server-only";

import { generateText, Output } from "ai";
import { Context, Effect, identity, Layer, Schedule } from "effect";

import { aiTelemetry } from "@/lib/observability/ai-telemetry";
import { AIError } from "../errors";
import { AIProvider, AIProviderLayer } from "./AIProvider";
import { AIProviderConfig } from "./AIProviderConfig";
import type { GenerateObjectParams } from "./analysis-types";

// =============================================================================
// GenerationService
// =============================================================================

export class GenerationService extends Context.Service<GenerationService>()(
  "GenerationService",
  {
    make: Effect.gen(function* () {
      const provider = yield* AIProvider;
      const config = yield* AIProviderConfig;

      /**
       * Generate a structured object from a Zod schema.
       * Includes retry with exponential backoff for transient failures.
       */
      const generateObject = <T>(
        params: GenerateObjectParams<T>,
      ): Effect.Effect<T, AIError> =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            // The signal aborts when this fiber is interrupted — by the
            // per-attempt timeout below or by a caller's own. Without it the
            // provider request ran to completion and its answer was thrown
            // away, still billed.
            try: (abortSignal) =>
              generateText({
                abortSignal,
                telemetry: aiTelemetry(
                  params.functionId ?? "generation.generateObject",
                  params.telemetryContext,
                ),
                runtimeContext: params.telemetryContext,
                model: provider.languageModel,
                output: Output.object({ schema: params.schema }),
                prompt: params.prompt,
                system: params.system,
                temperature: params.temperature ?? 0.3,
                maxOutputTokens: params.maxTokens,
                providerOptions: {
                  mistral: {
                    structuredOutputs: true,
                    strictJsonSchema: true,
                  },
                },
              }),
            catch: (cause) =>
              new AIError({
                cause,
                message:
                  cause instanceof Error
                    ? cause.message
                    : "Structured output generation failed",
                provider: config.providerName,
                retryable: true,
              }),
          });

          // `output` is a getter: on a response the schema could not parse it
          // throws (AI_NoOutputGeneratedError) rather than returning nothing.
          // Reading it outside a catch made that a defect, which killed the
          // whole analysis instead of retrying the one call — seen once in an
          // eval run against the live provider. A stubbed model raises the
          // same error inside the promise, so only the live path reaches this
          // branch; the test below covers the unparseable answer, not the
          // throwing getter.
          const output = yield* Effect.try({
            try: () => result.output,
            catch: (cause) =>
              new AIError({
                cause,
                message: "Model did not generate a valid object",
                provider: config.providerName,
                retryable: true,
              }),
          });

          if (!output) {
            return yield* new AIError({
              cause: null,
              message: "Model did not generate a valid object",
              provider: config.providerName,
              retryable: true,
            });
          }

          return output as T;
        }).pipe(
          // Bound one attempt, when the caller asks for it: a provider that
          // never answers is a transient failure, not a reason to hold the
          // analysis open. Opt-in, not a default — the 90 s figure that used
          // to be the default came from one form's stall, and applying it to
          // a pipeline whose own latency nobody has measured turns a slow
          // success into a hard failure. Each form sets its own budget.
          params.timeout === undefined
            ? identity
            : Effect.timeoutOrElse({
                duration: params.timeout,
                orElse: () =>
                  Effect.fail(
                    new AIError({
                      cause: null,
                      message: `Generation timed out after ${String(params.timeout)}`,
                      provider: config.providerName,
                      retryable: true,
                    }),
                  ),
              }),
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("1 second"),
            while: (error) =>
              error._tag === "AIError" && error.retryable === true,
          }),
          // The message, never the cause: an AI SDK error carries the request
          // body, i.e. the prompt with the respondent's answers.
          Effect.tapError((error) =>
            Effect.logError(`generation failed: ${error.message}`, {
              tag: error._tag,
              provider: error.provider,
              retryable: error.retryable,
            }),
          ),
          Effect.withSpan("generation.generateObject", {
            attributes: { provider: config.providerName },
          }),
        );

      return {
        generateObject,
      };
    }),
  },
) {
  static readonly layerWithoutDependencies = Layer.effect(this, this.make);
  static readonly layer = this.layerWithoutDependencies.pipe(
    Layer.provide(AIProviderLayer),
  );
}
