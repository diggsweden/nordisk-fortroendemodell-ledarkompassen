/**
 * Mistral AI provider service with Effect Config-based configuration.
 *
 * INTERNAL MODULE - Used by AIProvider for provider selection.
 *
 * This module provides the Mistral language model instance via Effect's
 * dependency injection. Configuration is read from environment variables
 * using Effect's Config module:
 *
 * - MISTRAL_API_KEY (required) - API key for Mistral
 * - MISTRAL_MODEL_NAME (required) - Model name to use (e.g., "mistral-large-2512")
 *
 * Configuration errors (ConfigError) are handled at the layer boundary,
 * not within AIService, keeping error concerns separated.
 */

import { createMistral } from "@ai-sdk/mistral";
import { Config, Effect, Redacted } from "effect";
import { wrapModelWithDevTools } from "@/lib/ai/utils";
import type { AIProviderService } from "./AIProvider";

// =============================================================================
// Mistral AI Provider Service
// =============================================================================

/**
 * Mistral AI Provider Service.
 *
 * Provides a configured Mistral language model instance with model ID.
 * This is an internal service - consumers should use AIProvider instead.
 *
 * Configuration from environment variables:
 * - MISTRAL_API_KEY (required, redacted in logs)
 * - MISTRAL_MODEL_NAME (required)
 *
 * @example Usage in layer composition
 * ```typescript
 * // Used internally by AIProvider layer selection
 * const provider = yield* MistralAIProvider;
 * const model = provider.languageModel;
 * const modelId = provider.modelId;
 * ```
 *
 * @remarks
 * ConfigError is surfaced at this layer boundary if required config is missing.
 * This keeps configuration concerns separate from AI streaming logic.
 */
export class MistralAIProvider extends Effect.Service<MistralAIProvider>()(
  "MistralAIProvider",
  {
    effect: Effect.gen(function* () {
      // Read required API key (redacted in logs for security)
      const apiKey = yield* Config.redacted("MISTRAL_API_KEY");

      // Read required model name
      const modelId = yield* Config.string("MISTRAL_MODEL_NAME");

      // Create the configured provider instance
      const provider = createMistral({
        apiKey: Redacted.value(apiKey),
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
