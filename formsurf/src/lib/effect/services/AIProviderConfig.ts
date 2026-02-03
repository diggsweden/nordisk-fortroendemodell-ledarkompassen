/**
 * AI Provider configuration service with Effect Config-based configuration.
 *
 * INTERNAL MODULE - Not exported from services/index.ts
 *
 * This module provides unified AI provider configuration that allows runtime
 * selection between different AI providers (Mistral, OpenAI) via environment
 * variables. Configuration is read using Effect's Config module:
 *
 * - AI_PROVIDER (optional, defaults to "mistral") - Which provider to use
 * - AI_MODEL_ID (optional) - Model ID, defaults based on provider
 *
 * The module also provides a unified AIProvider type that abstracts over
 * the concrete provider implementations.
 */

import type { MistralProvider as MistralProviderType } from "@ai-sdk/mistral";
import type { OpenAIProvider } from "@ai-sdk/openai";
import { Config, Context, Effect, Layer } from "effect";

import { MistralProvider, MistralProviderLayer } from "./MistralProvider";
import { OpenAiProvider, OpenAiProviderLayer } from "./OpenAiProvider";

// =============================================================================
// Types
// =============================================================================

/**
 * Supported AI provider names.
 */
export type AIProviderName = "mistral" | "openai";

/**
 * Default model IDs per provider.
 */
export const DEFAULT_MODELS: Record<AIProviderName, string> = {
  mistral: "mistral-large-2512",
  openai: "gpt-4o-mini",
};

/**
 * Union type for all supported AI provider instances.
 * Both Mistral and OpenAI providers follow the same callable interface.
 */
export type AIProviderInstance = MistralProviderType | OpenAIProvider;

/**
 * AI provider configuration values.
 */
export type AIProviderConfigValues = {
  /** Which provider is configured ("mistral" | "openai") */
  providerName: AIProviderName;
  /** Model ID to use (provider-specific) */
  modelId: string;
};

// =============================================================================
// AIProvider Context Tag (Unified Provider)
// =============================================================================

/**
 * Context tag for the unified AI provider instance.
 *
 * This abstracts over MistralProvider and OpenAiProvider, allowing
 * AIService to work with either provider without knowing which is active.
 */
export class AIProvider extends Context.Tag("AIProvider")<
  AIProvider,
  AIProviderInstance
>() {}

// =============================================================================
// AIProviderConfig Context Tag
// =============================================================================

/**
 * Context tag for AI provider configuration.
 *
 * Provides the selected provider name and model ID to consumers.
 */
export class AIProviderConfig extends Context.Tag("AIProviderConfig")<
  AIProviderConfig,
  AIProviderConfigValues
>() {}

// =============================================================================
// Configuration Layer
// =============================================================================

/**
 * Layer that reads AI provider configuration from environment.
 *
 * Reads configuration from environment variables:
 * - AI_PROVIDER (optional, defaults to "mistral")
 * - AI_MODEL_ID (optional, defaults based on provider)
 */
export const AIProviderConfigLayer = Layer.effect(
  AIProviderConfig,
  Effect.gen(function* () {
    // Read provider name with default
    const providerRaw = yield* Config.string("AI_PROVIDER").pipe(
      Config.withDefault("mistral"),
    );

    // Validate provider name
    const providerName: AIProviderName =
      providerRaw === "openai" ? "openai" : "mistral";

    // Read model ID with provider-specific default
    const modelId = yield* Config.string("AI_MODEL_ID").pipe(
      Config.withDefault(DEFAULT_MODELS[providerName]),
    );

    return { providerName, modelId };
  }),
);

// =============================================================================
// Provider Selection Layers
// =============================================================================

/**
 * Layer that provides AIProvider based on configuration.
 *
 * This layer reads AI_PROVIDER from environment and wires up the
 * appropriate concrete provider (MistralProvider or OpenAiProvider).
 *
 * @example Usage in layer composition
 * ```typescript
 * const AppLayer = Layer.mergeAll(
 *   FormService.Default,
 *   AIService.Default.pipe(Layer.provide(AIProviderLive))
 * );
 * ```
 */
export const AIProviderLive = Layer.unwrapEffect(
  Effect.gen(function* () {
    const config = yield* AIProviderConfig;

    if (config.providerName === "openai") {
      // Use OpenAI provider
      return Layer.effect(
        AIProvider,
        Effect.gen(function* () {
          return yield* OpenAiProvider;
        }),
      ).pipe(Layer.provide(OpenAiProviderLayer));
    }

    // Default to Mistral provider
    return Layer.effect(
      AIProvider,
      Effect.gen(function* () {
        return yield* MistralProvider;
      }),
    ).pipe(Layer.provide(MistralProviderLayer));
  }),
).pipe(Layer.provide(AIProviderConfigLayer));

/**
 * Complete layer that provides both AIProviderConfig and AIProvider.
 *
 * Use this when you need access to both the configuration values
 * and the provider instance.
 */
export const AIProviderFullLayer = Layer.merge(
  AIProviderConfigLayer,
  AIProviderLive,
);
