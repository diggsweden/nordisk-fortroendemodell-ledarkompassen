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
import { Config, Context, Effect, Layer, Redacted } from "effect";

import { MISTRAL_EU_SERVER_URL } from "@/lib/ai/mistral-endpoint";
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
export class MistralAIProvider extends Context.Service<MistralAIProvider>()(
  "MistralAIProvider",
  {
    make: Effect.gen(function* () {
      // Read required API key (redacted in logs for security)
      const apiKey = yield* Config.Redacted("MISTRAL_API_KEY");

      // Read required model name
      const modelId = yield* Config.String("MISTRAL_MODEL_NAME");

      // Pinned to the EU endpoint; the SDK default is the global one.
      const provider = createMistral({
        apiKey: Redacted.value(apiKey),
        baseURL: `${MISTRAL_EU_SERVER_URL}/v1`,
      });

      // DevTools telemetry is registered globally (see lib/effect/telemetry.ts)
      // and captures this model's calls automatically — no wrapping needed.
      return {
        languageModel: provider(modelId),
        modelId,
      } satisfies AIProviderService;
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
