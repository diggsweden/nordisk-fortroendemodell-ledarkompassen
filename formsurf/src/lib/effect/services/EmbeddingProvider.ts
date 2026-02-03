/**
 * Embedding provider service for vector embeddings.
 *
 * INTERNAL MODULE - Provided to ChromaService via Layer.provide.
 *
 * This module abstracts the embedding function used by ChromaDB, allowing
 * different embedding providers to be swapped (OpenAI, Mistral, Cohere, local models).
 *
 * Configuration is read from environment variables using Effect's Config module:
 *
 * - MISTRAL_API_KEY (required) - API key for Mistral
 * - EMBEDDING_MODEL (optional) - Model name, defaults to mistral-embed
 */

import { Mistral } from "@mistralai/mistralai";
import type { EmbeddingFunction } from "chromadb";
import { Config, Context, Effect, Layer, Redacted } from "effect";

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
export class EmbeddingProvider extends Context.Tag("EmbeddingProvider")<
  EmbeddingProvider,
  EmbeddingFunction
>() {}

// =============================================================================
// Mistral Embedding Function
// =============================================================================

/**
 * Custom embedding function for ChromaDB using Mistral's embedding API.
 */
class MistralEmbeddingFunction implements EmbeddingFunction {
  private client: Mistral;
  private modelName: string;

  constructor(apiKey: string, modelName: string) {
    this.client = new Mistral({ apiKey });
    this.modelName = modelName;
  }

  async generate(texts: string[]): Promise<number[][]> {
    const response = await this.client.embeddings.create({
      model: this.modelName,
      inputs: texts,
    });

    return response.data
      .map((d) => d.embedding)
      .filter((embedding): embedding is number[] => embedding !== undefined);
  }
}

// =============================================================================
// Mistral Embedding Layer
// =============================================================================

/**
 * Layer that creates a Mistral embedding function from Effect Config.
 *
 * Reads configuration from environment variables:
 * - MISTRAL_API_KEY (required, redacted in logs)
 * - EMBEDDING_MODEL (optional, defaults to mistral-embed)
 *
 * @example Usage in layer composition
 * ```typescript
 * const ChromaServiceLayer = ChromaServiceLive.pipe(
 *   Layer.provide(MistralEmbeddingLayer)
 * );
 * ```
 *
 * @remarks
 * ConfigError is surfaced at this layer boundary if MISTRAL_API_KEY is missing.
 * This keeps configuration concerns separate from ChromaService logic.
 */
export const MistralEmbeddingLayer = Layer.effect(
  EmbeddingProvider,
  Effect.gen(function* () {
    // Read required API key (redacted in logs for security)
    const apiKey = yield* Config.redacted("MISTRAL_API_KEY");

    // Read optional model name with default
    const modelName = yield* Config.string("EMBEDDING_MODEL").pipe(
      Config.withDefault("mistral-embed"),
    );

    // Create and return the configured embedding function
    return new MistralEmbeddingFunction(Redacted.value(apiKey), modelName);
  }),
);
