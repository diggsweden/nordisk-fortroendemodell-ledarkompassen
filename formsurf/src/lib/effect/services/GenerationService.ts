/**
 * Generation service for structured output and text generation.
 *
 * Provides composable primitives for AI generation with retry logic.
 * Used by form-owned analyze functions.
 *
 * Dependencies: AIProvider, AIProviderConfig
 */
import "server-only";

import {
  type GenerateTextResult as AISDKGenerateTextResult,
  generateText,
  Output,
  stepCountIs,
  type ToolSet,
} from "ai";
import { Effect, Schedule } from "effect";

import { AIError } from "../errors";
import { AIProvider, AIProviderLayer } from "./AIProvider";
import { AIProviderConfig } from "./AIProviderConfig";
import type {
  GenerateObjectParams,
  GenerateTextParams,
} from "./analysis-types";

// =============================================================================
// GenerationService
// =============================================================================

export class GenerationService extends Effect.Service<GenerationService>()(
  "GenerationService",
  {
    dependencies: [AIProviderLayer],
    effect: Effect.gen(function* () {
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
            try: () =>
              generateText({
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

          if (!result.output) {
            return yield* new AIError({
              cause: null,
              message: "Model did not generate a valid object",
              provider: config.providerName,
              retryable: true,
            });
          }

          return result.output as T;
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("1 second"),
            while: (error) =>
              error._tag === "AIError" && error.retryable === true,
          }),
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("generation.generateObject", {
            attributes: { provider: config.providerName },
          }),
        );

      /**
       * Generate text with tool calling support.
       * Used for agent loops and multi-step generation.
       */
      const generateTextWithTools = (
        params: GenerateTextParams,
      ): Effect.Effect<AISDKGenerateTextResult<ToolSet, never>, AIError> =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: () =>
              generateText({
                model: provider.languageModel,
                tools: params.tools as ToolSet,
                activeTools: params.activeTools,
                prompt: params.prompt,
                system: params.system,
                temperature: params.temperature ?? 0.3,
                maxOutputTokens: params.maxTokens,
                stopWhen: stepCountIs(params.maxSteps ?? 10),
                providerOptions: {
                  mistral: { parallelToolCalls: true },
                },
              }),
            catch: (cause) =>
              new AIError({
                cause,
                message:
                  cause instanceof Error
                    ? cause.message
                    : "Text generation failed",
                provider: config.providerName,
                retryable: true,
              }),
          });

          return result;
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("1 second"),
            while: (error) =>
              error._tag === "AIError" && error.retryable === true,
          }),
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("generation.generateText", {
            attributes: { provider: config.providerName },
          }),
        );

      return {
        generateObject,
        generateText: generateTextWithTools,
      };
    }),
  },
) {}
