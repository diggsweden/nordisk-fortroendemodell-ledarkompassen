/**
 * AI Provider configuration service.
 *
 * This module provides configuration for AI provider selection.
 * The actual provider implementation is in AIProvider.ts.
 *
 * Configuration is read from environment variables using Effect's Config module:
 * - AI_PROVIDER (required) - Which provider to use: "mistral" | "openai"
 */

import { Config, Context, Effect, Layer } from "effect";

// =============================================================================
// Types
// =============================================================================

/**
 * Supported AI provider names.
 */
export type AIProviderName = "mistral" | "openai";

/**
 * AI provider configuration values.
 */
export type AIProviderConfigValues = {
  /** Which provider is configured ("mistral" | "openai") */
  readonly providerName: AIProviderName;
};

// =============================================================================
// AIProviderConfig Context Tag
// =============================================================================

/**
 * Context tag for AI provider configuration.
 *
 * Provides the selected provider name to consumers that need to know
 * which provider is active (e.g., for error messages, logging).
 */
export class AIProviderConfig extends Context.Service<
  AIProviderConfig,
  AIProviderConfigValues
>()("AIProviderConfig") {}

// =============================================================================
// Configuration Layer
// =============================================================================

/**
 * Layer that reads AI provider configuration from environment.
 *
 * Reads configuration from environment variables:
 * - AI_PROVIDER (required) - "mistral" | "openai"
 */
export const AIProviderConfigLayer = Layer.effect(
  AIProviderConfig,
  Effect.gen(function* () {
    // Read provider name (required)
    const providerRaw = yield* Config.String("AI_PROVIDER");

    // Validate provider name
    const providerName: AIProviderName =
      providerRaw === "openai" ? "openai" : "mistral";

    yield* Effect.log(`AIProviderConfig: ${providerName}`);

    return { providerName };
  }),
);
