/**
 * OpenAI provider service with Effect Config-based configuration.
 *
 * INTERNAL MODULE - Not exported from services/index.ts
 *
 * This module provides the OpenAI provider instance to AIService via
 * Effect's dependency injection. Configuration is read from environment
 * variables using Effect's Config module:
 *
 * - OPENAI_API_KEY (required) - API key for OpenAI
 * - OPENAI_BASE_URL (optional) - Base URL override
 * - OPENAI_ORGANIZATION (optional) - Organization ID
 *
 * Configuration errors (ConfigError) are handled at the layer boundary,
 * not within AIService, keeping error concerns separated.
 */

import { createOpenAI, type OpenAIProvider } from "@ai-sdk/openai";
import { Config, Context, Effect, Layer, Option, Redacted } from "effect";

// =============================================================================
// OpenAI Provider Context Tag
// =============================================================================

/**
 * Context tag for the configured OpenAI provider instance.
 *
 * This is an internal service - consumers should use AIService instead.
 * The provider is created with configuration from environment variables
 * and injected into AIService via Effect's dependency injection.
 */
export class OpenAiProvider extends Context.Tag("OpenAiProvider")<
  OpenAiProvider,
  OpenAIProvider
>() {}

// =============================================================================
// OpenAI Provider Layer
// =============================================================================

/**
 * Layer that creates the OpenAI provider from Effect Config.
 *
 * Reads configuration from environment variables:
 * - OPENAI_API_KEY (required, redacted in logs)
 * - OPENAI_BASE_URL (optional, defaults to OpenAI API)
 * - OPENAI_ORGANIZATION (optional)
 *
 * @example Usage in layer composition
 * ```typescript
 * const AppLayer = Layer.mergeAll(
 *   FormService.Default,
 *   AIService.Default.pipe(Layer.provide(OpenAiProviderLayer))
 * );
 * ```
 *
 * @remarks
 * ConfigError is surfaced at this layer boundary, not within AIService.
 * This keeps configuration concerns separate from AI streaming logic.
 */
export const OpenAiProviderLayer = Layer.effect(
  OpenAiProvider,
  Effect.gen(function* () {
    // Read required API key (redacted in logs for security)
    const apiKey = yield* Config.redacted("OPENAI_API_KEY");

    // Read optional base URL with default
    const baseURL = yield* Config.string("OPENAI_BASE_URL").pipe(
      Config.withDefault("https://api.openai.com/v1"),
    );

    // Read optional organization ID
    const organization = yield* Config.string("OPENAI_ORGANIZATION").pipe(
      Config.option,
    );

    // Create and return the configured provider instance
    return createOpenAI({
      apiKey: Redacted.value(apiKey),
      baseURL,
      organization: Option.isSome(organization)
        ? organization.value
        : undefined,
    });
  }),
);
