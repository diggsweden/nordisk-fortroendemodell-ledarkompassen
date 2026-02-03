/**
 * Unified AI Provider service.
 *
 * This module provides the AIProvider service that abstracts over different
 * AI provider implementations (Mistral, OpenAI). The provider is selected
 * based on the AI_PROVIDER environment variable.
 *
 * Dependencies:
 * - AIProviderConfig: To determine which provider to use
 *
 * Each provider reads its own configuration:
 * - Mistral: MISTRAL_API_KEY, MISTRAL_MODEL_NAME
 * - OpenAI: OPENAI_API_KEY, OPENAI_MODEL_NAME, OPENAI_BASE_URL, OPENAI_ORGANIZATION
 */

import type { LanguageModel } from "ai";
import { Context, Effect, Layer } from "effect";

import { MistralAIProvider } from "./AIMistralProvider";
import { OpenAIAIProvider } from "./AIOpenAiProvider";
import { AIProviderConfig, AIProviderConfigLayer } from "./AIProviderConfig";

// =============================================================================
// Types
// =============================================================================

/**
 * AI provider service interface.
 *
 * Both MistralAIProvider and OpenAIAIProvider implement this interface,
 * allowing AIService to work with either provider without knowing which is active.
 */
export type AIProviderService = {
  /** The configured language model instance */
  readonly languageModel: LanguageModel;
  /** The model ID being used */
  readonly modelId: string;
};

// =============================================================================
// AIProvider Context Tag
// =============================================================================

/**
 * Context tag for the unified AI provider service.
 *
 * This abstracts over MistralAIProvider and AIOpenAIProvider, allowing
 * AIService to work with either provider without knowing which is active.
 *
 * The provider exposes:
 * - languageModel: The configured LanguageModel instance
 * - modelId: The model ID being used
 */
export class AIProvider extends Context.Tag("AIProvider")<
  AIProvider,
  AIProviderService
>() {}

// =============================================================================
// Provider Selection Layer
// =============================================================================

/**
 * Layer that provides AIProvider based on AI_PROVIDER configuration.
 *
 * This layer reads AI_PROVIDER from environment and wires up the
 * appropriate concrete provider (MistralAIProvider or OpenAIAIProvider).
 *
 * Dependencies:
 * - AIProviderConfig: To determine which provider to use
 *
 * @example Usage in layer composition
 * ```typescript
 * const AppLayer = Layer.mergeAll(
 *   FormService.Default,
 *   AIService.Default.pipe(Layer.provide(AIProviderLayer))
 * );
 * ```
 */
export const AIProviderLayer = Layer.unwrapEffect(
  Effect.gen(function* () {
    const config = yield* AIProviderConfig;

    if (config.providerName === "openai") {
      // Use OpenAI provider - map it to AIProvider tag
      return Layer.effect(AIProvider, OpenAIAIProvider).pipe(
        Layer.provide(OpenAIAIProvider.Default),
      );
    }

    // Default to Mistral provider - map it to AIProvider tag
    return Layer.effect(AIProvider, MistralAIProvider).pipe(
      Layer.provide(MistralAIProvider.Default),
    );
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
  AIProviderLayer,
);
