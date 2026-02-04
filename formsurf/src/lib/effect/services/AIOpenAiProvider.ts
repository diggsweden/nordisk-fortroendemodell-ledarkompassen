/**
 * OpenAI provider service with Effect Config-based configuration.
 *
 * INTERNAL MODULE - Used by AIProvider for provider selection.
 *
 * This module provides the OpenAI language model instance via Effect's
 * dependency injection. Configuration is read from environment variables
 * using Effect's Config module:
 *
 * - OPENAI_API_KEY (required) - API key for OpenAI
 * - OPENAI_MODEL_NAME (required) - Model name to use (e.g., "gpt-4o-mini")
 * - OPENAI_BASE_URL (optional) - Base URL override
 * - OPENAI_ORGANIZATION (optional) - Organization ID
 *
 * Configuration errors (ConfigError) are handled at the layer boundary,
 * not within AIService, keeping error concerns separated.
 */

import { createOpenAI } from "@ai-sdk/openai";
import { Config, Effect, Option, Redacted } from "effect";
import { wrapModelWithDevTools } from "@/lib/ai/utils";
import type { AIProviderService } from "./AIProvider";

// =============================================================================
// OpenAI Provider Service
// =============================================================================

/**
 * OpenAI Provider Service.
 *
 * Provides a configured OpenAI language model instance with model ID.
 * This is an internal service - consumers should use AIProvider instead.
 *
 * Configuration from environment variables:
 * - OPENAI_API_KEY (required, redacted in logs)
 * - OPENAI_MODEL_NAME (required)
 * - OPENAI_BASE_URL (optional, defaults to OpenAI API)
 * - OPENAI_ORGANIZATION (optional)
 *
 * @example Usage in layer composition
 * ```typescript
 * // Used internally by AIProvider layer selection
 * const provider = yield* OpenAIAIProvider;
 * const model = provider.languageModel;
 * const modelId = provider.modelId;
 * ```
 *
 * @remarks
 * ConfigError is surfaced at this layer boundary if required config is missing.
 * This keeps configuration concerns separate from AI streaming logic.
 */
export class OpenAIAIProvider extends Effect.Service<OpenAIAIProvider>()(
  "OpenAIAIProvider",
  {
    effect: Effect.gen(function* () {
      // Read required API key (redacted in logs for security)
      const apiKey = yield* Config.redacted("OPENAI_API_KEY");

      // Read required model name
      const modelId = yield* Config.string("OPENAI_MODEL_NAME");

      // Read optional base URL with default
      const baseURL = yield* Config.string("OPENAI_BASE_URL").pipe(
        Config.withDefault("https://api.openai.com/v1"),
      );

      // Read optional organization ID
      const organization = yield* Config.string("OPENAI_ORGANIZATION").pipe(
        Config.option,
      );

      // Create the configured provider instance
      const provider = createOpenAI({
        apiKey: Redacted.value(apiKey),
        baseURL,
        organization: Option.isSome(organization)
          ? organization.value
          : undefined,
      });

      const languageModel =
        process.env.NODE_ENV === "development"
          ? wrapModelWithDevTools(provider(modelId))
          : provider(modelId);

      // Return the language model and model ID
      return {
        languageModel,
        modelId,
      } satisfies AIProviderService;
    }),
  },
) {}
