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

import { ChromaClient } from "chromadb";
import { Config, Context, Effect, Layer, Redacted } from "effect";

import { AIProviderConfig } from "./AIProviderConfig";
import { EmbeddingProvider, EmbeddingProviderLayer } from "./EmbeddingProvider";

// =============================================================================
// Configuration
// =============================================================================

const ChromaConfig = Config.all({
  host: Config.String("CHROMA_HOST").pipe(Config.withDefault("localhost")),
  port: Config.Number("CHROMA_PORT").pipe(Config.withDefault(8000)),
  ssl: Config.Boolean("CHROMA_SSL").pipe(Config.withDefault(false)),
  authToken: Config.Redacted("CHROMA_AUTH_TOKEN").pipe(Config.option),
});

// =============================================================================
// ChromaProvider Service
// =============================================================================

/**
 * Service providing configured ChromaDB client, embedding function, and provider name.
 *
 * Dependencies:
 * - EmbeddingProvider: For vector embeddings (selected by AI_PROVIDER)
 * - AIProviderConfig: For provider name (used in collection metadata)
 */
export class ChromaProvider extends Context.Service<ChromaProvider>()(
  "ChromaProvider",
  {
    make: Effect.gen(function* () {
      // Read config
      const config = yield* ChromaConfig;
      const { providerName } = yield* AIProviderConfig;

      // Build auth config if token is provided
      const auth =
        config.authToken._tag === "Some"
          ? {
              provider: "token" as const,
              credentials: Redacted.value(config.authToken.value),
            }
          : undefined;

      // Dependency injection: get embedding function from context
      const embeddingFunction = yield* EmbeddingProvider;

      // Initialize client
      const client = new ChromaClient({
        ssl: config.ssl,
        host: config.host,
        port: config.port,
        auth,
      });

      return { client, embeddingFunction, providerName };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(EmbeddingProviderLayer),
  );
}
