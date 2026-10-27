/**
 * Embedding provider service for vector embeddings.
 *
 * INTERNAL MODULE - Provided to ChromaService via Layer.provide.
 *
 * This module abstracts the embedding function used by ChromaDB, allowing
 * different embedding providers to be swapped based on AI_PROVIDER configuration.
 *
 * Provider selection is based on AI_PROVIDER environment variable:
 * - "mistral" -> MistralEmbeddingProvider (MISTRAL_API_KEY, MISTRAL_EMBEDDING_MODEL)
 * - "openai" -> OpenAIEmbeddingProvider (OPENAI_API_KEY, OPENAI_EMBEDDING_MODEL)
 */

import { OpenAIEmbeddingFunction } from "@chroma-core/openai";
import type { EmbeddingFunction } from "chromadb";
import { Config, Context, Effect, Layer, Redacted } from "effect";

import { MistralEuEmbeddingFunction } from "@/lib/ai/mistral-embedding-function";

import { AIProviderConfig } from "./AIProviderConfig";

// =============================================================================
// Embedding Provider Context Tag
// =============================================================================

/**
 * Context tag for the embedding function.
 *
 * This is an internal service - consumers should use ChromaService instead.
 * The embedding function is created with configuration from environment
 * variables and injected into ChromaService via Effect's dependency injection.
 *
 * The interface matches ChromaDB's EmbeddingFunction for compatibility.
 */
export class EmbeddingProvider extends Context.Service<
  EmbeddingProvider,
  EmbeddingFunction
>()("EmbeddingProvider") {}

// =============================================================================
// OpenAI Embedding Service
// =============================================================================

/**
 * OpenAI Embedding Provider Service.
 *
 * Provides an OpenAI embedding function for ChromaDB.
 *
 * Configuration from environment variables:
 * - OPENAI_API_KEY (required, redacted in logs)
 * - OPENAI_EMBEDDING_MODEL (required)
 */
export class OpenAIEmbeddingProvider extends Context.Service<OpenAIEmbeddingProvider>()(
  "OpenAIEmbeddingProvider",
  {
    make: Effect.gen(function* () {
      const apiKey = yield* Config.Redacted("OPENAI_API_KEY");
      const modelName = yield* Config.String("OPENAI_EMBEDDING_MODEL");

      return new OpenAIEmbeddingFunction({
        modelName,
        apiKey: Redacted.value(apiKey),
      });
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}

// =============================================================================
// Mistral Embedding Service
// =============================================================================

/**
 * Mistral Embedding Provider Service.
 *
 * Provides a Mistral embedding function for ChromaDB, pinned to the EU
 * endpoint (see lib/ai/mistral-endpoint.ts).
 *
 * Configuration from environment variables:
 * - MISTRAL_API_KEY (required, redacted in logs)
 * - MISTRAL_EMBEDDING_MODEL (required)
 */
export class MistralEmbeddingProvider extends Context.Service<MistralEmbeddingProvider>()(
  "MistralEmbeddingProvider",
  {
    make: Effect.gen(function* () {
      const apiKey = yield* Config.Redacted("MISTRAL_API_KEY");
      const model = yield* Config.String("MISTRAL_EMBEDDING_MODEL");

      return new MistralEuEmbeddingFunction({
        apiKey: Redacted.value(apiKey),
        model,
      });
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}

// =============================================================================
// Embedding Provider Selection Layer
// =============================================================================

/**
 * Layer that provides EmbeddingProvider based on AI_PROVIDER configuration.
 *
 * This layer reads AI_PROVIDER from environment and wires up the
 * appropriate embedding provider (OpenAI or Mistral).
 *
 * Dependencies:
 * - AIProviderConfig: To determine which provider to use
 *
 * @example Usage in layer composition
 * ```typescript
 * const ChromaServiceLayer = ChromaServiceLive.pipe(
 *   Layer.provide(EmbeddingProviderLayer)
 * );
 * ```
 */
export const EmbeddingProviderLayer = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* AIProviderConfig;

    if (config.providerName === "openai") {
      // Use OpenAI embedding provider
      return Layer.effect(EmbeddingProvider, OpenAIEmbeddingProvider).pipe(
        Layer.provide(OpenAIEmbeddingProvider.layer),
      );
    }

    // Default to Mistral embedding provider
    return Layer.effect(EmbeddingProvider, MistralEmbeddingProvider).pipe(
      Layer.provide(MistralEmbeddingProvider.layer),
    );
  }),
);
