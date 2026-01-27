/**
 * ChromaDB provider service.
 *
 * Provides a configured ChromaDB client and embedding function.
 *
 * Dependencies:
 * - EmbeddingProvider: For vector embeddings
 *
 * Configuration is read from environment variables:
 * - CHROMA_HOST (optional) - ChromaDB hostname, defaults to localhost
 * - CHROMA_PORT (optional) - ChromaDB port, defaults to 8000
 * - CHROMA_SSL (optional) - Use HTTPS if 'true', defaults to false
 * - CHROMA_AUTH_TOKEN (optional) - Bearer token for authentication
 */

import { Config, Effect, Redacted } from 'effect';
import { ChromaClient } from 'chromadb';
import type { EmbeddingFunction } from 'chromadb';

import { EmbeddingProvider, OpenAiEmbeddingLayer } from './EmbeddingProvider';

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
// ChromaProvider Service
// =============================================================================

/**
 * Service providing configured ChromaDB client and embedding function.
 *
 * Dependencies:
 * - EmbeddingProvider: For vector embeddings (OpenAI, Cohere, etc.)
 */
export class ChromaProvider extends Effect.Service<ChromaProvider>()('ChromaProvider', {
  dependencies: [OpenAiEmbeddingLayer],
  effect: Effect.gen(function* () {
    // Read config
    const config = yield* ChromaConfig;
    const protocol = config.ssl ? 'https' : 'http';
    const chromaUrl = `${protocol}://${config.host}:${String(config.port)}`;

    // Build auth config if token is provided
    const auth = config.authToken._tag === 'Some'
      ? { provider: 'token' as const, credentials: Redacted.value(config.authToken.value) }
      : undefined;

    // Dependency injection: get embedding function from context
    const embeddingFunction: EmbeddingFunction = yield* EmbeddingProvider;

    // Initialize client
    const client = new ChromaClient({
      ssl: config.ssl,
      host: config.host,
      port: config.port,
      auth,
    });

    yield* Effect.log(`ChromaProvider: ${chromaUrl}`);

    return { client, embeddingFunction };
  }),
}) {}
