/**
 * Mistral provider service with Effect Config-based configuration.
 *
 * INTERNAL MODULE - Not exported from services/index.ts
 *
 * This module provides the Mistral provider instance to AIService via
 * Effect's dependency injection. Configuration is read from environment
 * variables using Effect's Config module:
 *
 * - MISTRAL_API_KEY (required) - API key for Mistral
 *
 * Configuration errors (ConfigError) are handled at the layer boundary,
 * not within AIService, keeping error concerns separated.
 */

import { createMistral, type MistralProvider as MistralProviderType } from "@ai-sdk/mistral";
import { Config, Context, Effect, Layer, Redacted } from "effect";

// =============================================================================
// Mistral Provider Context Tag
// =============================================================================

/**
 * Context tag for the configured Mistral provider instance.
 *
 * This is an internal service - consumers should use AIService instead.
 * The provider is created with configuration from environment variables
 * and injected into AIService via Effect's dependency injection.
 */
export class MistralProvider extends Context.Tag("MistralProvider")<
  MistralProvider,
  MistralProviderType
>() {}

// =============================================================================
// Mistral Provider Layer
// =============================================================================

/**
 * Layer that creates the Mistral provider from Effect Config.
 *
 * Reads configuration from environment variables:
 * - MISTRAL_API_KEY (required, redacted in logs)
 *
 * @example Usage in layer composition
 * ```typescript
 * const AppLayer = Layer.mergeAll(
 *   FormService.Default,
 *   AIService.Default.pipe(Layer.provide(MistralProviderLayer))
 * );
 * ```
 *
 * @remarks
 * ConfigError is surfaced at this layer boundary, not within AIService.
 * This keeps configuration concerns separate from AI streaming logic.
 */
export const MistralProviderLayer = Layer.effect(
  MistralProvider,
  Effect.gen(function* () {
    // Read required API key (redacted in logs for security)
    const apiKey = yield* Config.redacted("MISTRAL_API_KEY");

    // Create and return the configured provider instance
    return createMistral({
      apiKey: Redacted.value(apiKey),
    });
  }),
);
