/**
 * ChromaDB provider service.
 *
 * INTERNAL MODULE - Provided to FormKnowledgeService via Layer.provide.
 *
 * This module provides a configured ChromaDB client and embedding function.
 * It does not contain business logic — just client instantiation with
 * config validation.
 *
 * Configuration is read from environment variables using Effect's Config module:
 *
 * - CHROMA_HOST (optional) - ChromaDB hostname, defaults to localhost
 * - CHROMA_PORT (optional) - ChromaDB port, defaults to 8000
 * - CHROMA_SSL (optional) - Use HTTPS if 'true', defaults to false
 * - CHROMA_AUTH_TOKEN (optional) - Bearer token for authentication
 */

import { Config, Context, Effect, Layer, Redacted } from 'effect';
import { ChromaClient } from 'chromadb';
import type { EmbeddingFunction } from 'chromadb';

import { EmbeddingProvider, OpenAiEmbeddingLayer } from './EmbeddingProvider';

// =============================================================================
// ChromaProvider Context Tag
// =============================================================================

/**
 * Context tag for the configured ChromaDB client.
 *
 * This is an internal service - consumers should use FormKnowledgeService instead.
 * The client is created with configuration from environment variables
 * and injected into services via Effect's dependency injection.
 */
export class ChromaProvider extends Context.Tag('ChromaProvider')<
  ChromaProvider,
  {
    readonly client: ChromaClient;
    readonly embeddingFunction: EmbeddingFunction;
  }
>() {}

// =============================================================================
// Configuration
// =============================================================================

const ChromaConfig = Config.all({
  host: Config.string('CHROMA_HOST').pipe(Config.withDefault('localhost')),
  port: Config.number('CHROMA_PORT').pipe(Config.withDefault(8000)),
  ssl: Config.boolean('CHROMA_SSL').pipe(Config.withDefault(false)),
  authToken: Config.redacted('CHROMA_AUTH_TOKEN').pipe(Config.option),
});

// =============================================================================
// ChromaProvider Layer
// =============================================================================

/**
 * Layer that creates the ChromaDB client from Effect Config.
 *
 * Requires EmbeddingProvider to be provided via Layer.provide.
 *
 * Reads configuration from environment variables:
 * - CHROMA_HOST (optional, defaults to localhost)
 * - CHROMA_PORT (optional, defaults to 8000)
 * - CHROMA_SSL (optional, defaults to false)
 * - CHROMA_AUTH_TOKEN (optional, for bearer token auth)
 *
 * @example Usage with default OpenAI embeddings
 * ```typescript
 * const ChromaProviderLayer = ChromaProviderLive.pipe(
 *   Layer.provide(OpenAiEmbeddingLayer)
 * );
 * ```
 *
 * @example Usage with custom embedding provider
 * ```typescript
 * const CustomChromaLayer = ChromaProviderLive.pipe(
 *   Layer.provide(CohereEmbeddingLayer)
 * );
 * ```
 */
export const ChromaProviderLive = Layer.effect(
  ChromaProvider,
  Effect.gen(function* () {
    // Read config
    const config = yield* ChromaConfig;
    const protocol = config.ssl ? 'https' : 'http';
    const chromaUrl = `${protocol}://${config.host}:${String(config.port)}`;

    // Build auth config if token is provided
    const auth = config.authToken._tag === 'Some'
      ? { provider: 'token' as const, credentials: Redacted.value(config.authToken.value) }
      : undefined;

    // Dependency injection: get embedding function from context
    const embeddingFunction = yield* EmbeddingProvider;

    // Initialize client
    const client = new ChromaClient({
      ssl: config.ssl,
      host: config.host,
      port: config.port,
      auth
     });

    yield* Effect.log(`ChromaProvider: ${chromaUrl}`);

    return { client, embeddingFunction };
  })
);

// =============================================================================
// Composed Layer (with default OpenAI embeddings)
// =============================================================================

/**
 * ChromaProvider layer with default OpenAI embeddings.
 *
 * Use ChromaProviderLive directly if you need a custom embedding provider.
 */
export const ChromaProviderLayer = ChromaProviderLive.pipe(
  Layer.provide(OpenAiEmbeddingLayer)
);
