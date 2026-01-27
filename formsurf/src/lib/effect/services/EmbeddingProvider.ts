/**
 * Embedding provider service for vector embeddings.
 *
 * INTERNAL MODULE - Provided to ChromaService via Layer.provide.
 *
 * This module abstracts the embedding function used by ChromaDB, allowing
 * different embedding providers to be swapped (OpenAI, Cohere, local models).
 *
 * Configuration is read from environment variables using Effect's Config module:
 *
 * - OPENAI_API_KEY (required) - API key for OpenAI
 * - EMBEDDING_MODEL (optional) - Model name, defaults to text-embedding-3-small
 */

import { Config, Context, Effect, Layer, Redacted } from 'effect';
import { OpenAIEmbeddingFunction } from '@chroma-core/openai';
import type { EmbeddingFunction } from 'chromadb';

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
export class EmbeddingProvider extends Context.Tag('EmbeddingProvider')<
  EmbeddingProvider,
  EmbeddingFunction
>() {}

// =============================================================================
// OpenAI Embedding Layer
// =============================================================================

/**
 * Layer that creates an OpenAI embedding function from Effect Config.
 *
 * Reads configuration from environment variables:
 * - OPENAI_API_KEY (required, redacted in logs)
 * - EMBEDDING_MODEL (optional, defaults to text-embedding-3-small)
 *
 * @example Usage in layer composition
 * ```typescript
 * const ChromaServiceLayer = ChromaServiceLive.pipe(
 *   Layer.provide(OpenAiEmbeddingLayer)
 * );
 * ```
 *
 * @remarks
 * ConfigError is surfaced at this layer boundary if OPENAI_API_KEY is missing.
 * This keeps configuration concerns separate from ChromaService logic.
 */
export const OpenAiEmbeddingLayer = Layer.effect(
  EmbeddingProvider,
  Effect.gen(function* () {
    // Read required API key (redacted in logs for security)
    const apiKey = yield* Config.redacted('OPENAI_API_KEY');

    // Read optional model name with default
    const modelName = yield* Config.string('EMBEDDING_MODEL').pipe(
      Config.withDefault('text-embedding-3-small')
    );

    yield* Effect.log(`EmbeddingProvider: OpenAI ${modelName}`);

    // Create and return the configured embedding function
    return new OpenAIEmbeddingFunction({
      modelName,
      apiKey: Redacted.value(apiKey),
    });
  })
);
