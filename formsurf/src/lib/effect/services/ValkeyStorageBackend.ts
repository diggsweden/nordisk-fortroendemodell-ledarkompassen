/**
 * Valkey storage backend implementation.
 *
 * Provides a StorageBackend implementation backed by Valkey (Redis-compatible).
 * The client is initialized at layer construction time, failing fast if
 * configuration is missing or connection fails.
 *
 * INTERNAL MODULE - Used by StorageBackend for backend selection.
 *
 * Configuration via environment variables:
 * - VALKEY_HOST: Server host (required)
 * - VALKEY_PORT: Server port (default: 6379)
 * - VALKEY_DB: Logical database index (default: 0). Lets a test stack share a
 *   running Valkey with dev while keeping its keys in a separate DB.
 * - VALKEY_USERNAME: Optional authentication username
 * - VALKEY_PASSWORD: Optional authentication password
 */
import "server-only";

import { GlideClient, TimeUnit } from "@valkey/valkey-glide";
import { Config, Context, Effect, Layer } from "effect";

import { StorageError } from "../errors";
import type { SetOptions, StorageBackendService } from "./StorageBackend";

// =============================================================================
// Valkey Client Initialization
// =============================================================================

/**
 * Create the Valkey client from configuration.
 *
 * Reads configuration from environment and establishes connection.
 * Fails with ConfigError if required config is missing.
 */
const makeValkeyClient = Effect.gen(function* () {
  const host = yield* Config.String("VALKEY_HOST");
  const port = yield* Config.Int("VALKEY_PORT").pipe(Config.withDefault(6379));
  const databaseId = yield* Config.Int("VALKEY_DB").pipe(Config.withDefault(0));
  const username = yield* Config.String("VALKEY_USERNAME").pipe(Config.option);
  const password = yield* Config.String("VALKEY_PASSWORD").pipe(Config.option);

  const credentials =
    username._tag === "Some" && password._tag === "Some"
      ? { username: username.value, password: password.value }
      : undefined;

  const client = yield* Effect.tryPromise({
    try: () =>
      GlideClient.createClient({
        addresses: [{ host, port }],
        databaseId,
        credentials,
        requestTimeout: 10_000, // 10 seconds - we're storing big boy payloads.
      }),
    catch: (cause) =>
      new StorageError({
        operation: "get", // Using 'get' as closest match for connection
        key: "connection",
        message: `Failed to connect to Valkey at ${host}:${port}`,
        cause,
      }),
  });

  return client;
});

/**
 * Create the StorageBackend service from a Valkey client.
 */
const makeService = (client: GlideClient): StorageBackendService => ({
  get: (key: string) =>
    Effect.tryPromise({
      try: async () => {
        const result = await client.get(key);
        if (result === null) return null;
        // Handle GlideString (string | Buffer)
        return typeof result === "string" ? result : result.toString();
      },
      catch: (cause) =>
        new StorageError({
          operation: "get",
          key,
          message: `Failed to get key: ${key}`,
          cause,
        }),
    }).pipe(
      Effect.tapError((error) => Effect.logError(error)),
      Effect.withSpan("valkey.get", { attributes: { key } }),
    ),

  set: (key: string, value: string, options?: SetOptions) =>
    Effect.tryPromise({
      try: async () => {
        const expiry = options?.ttlSeconds
          ? { type: TimeUnit.Seconds, count: options.ttlSeconds }
          : undefined;
        await client.set(key, value, { expiry });
      },
      catch: (cause) =>
        new StorageError({
          operation: "set",
          key,
          message: `Failed to set key: ${key}`,
          cause,
        }),
    }).pipe(
      Effect.tapError((error) => Effect.logError(error)),
      Effect.withSpan("valkey.set", { attributes: { key } }),
    ),

  delete: (key: string) =>
    Effect.tryPromise({
      try: async () => {
        await client.del([key]);
      },
      catch: (cause) =>
        new StorageError({
          operation: "delete",
          key,
          message: `Failed to delete key: ${key}`,
          cause,
        }),
    }).pipe(
      Effect.tapError((error) => Effect.logError(error)),
      Effect.withSpan("valkey.delete", { attributes: { key } }),
    ),
});

// =============================================================================
// Valkey Storage Backend Service
// =============================================================================

/**
 * Valkey storage backend service.
 *
 * Initializes the Valkey client at construction time and provides
 * the storage operations. Fails if VALKEY_HOST is not configured
 * or if connection fails.
 *
 * @example
 * ```typescript
 * const backend = yield* ValkeyStorageBackend;
 * ```
 */
export class ValkeyStorageBackend extends Context.Service<ValkeyStorageBackend>()(
  "ValkeyStorageBackend",
  {
    make: Effect.map(makeValkeyClient, makeService),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
