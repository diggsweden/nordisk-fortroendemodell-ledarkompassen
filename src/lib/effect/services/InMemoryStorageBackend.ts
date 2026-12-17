/**
 * In-memory storage backend implementation.
 *
 * Provides a StorageBackend implementation using an in-memory Map.
 * Useful for development and testing when Valkey is not available.
 *
 * INTERNAL MODULE - Used by StorageBackend for backend selection.
 *
 * Features:
 * - TTL support with automatic cleanup on access
 * - No external dependencies
 * - Data does not persist across restarts
 */
import "server-only";

import { Context, Effect, Layer } from "effect";

import type { SetOptions, StorageBackendService } from "./StorageBackend";

// =================================================T============================
// In-Memory Storage
// =============================================================================

type StoredEntry = {
  value: string;
  expiresAt: number | null; // null means no expiration
};

/**
 * In-memory storage map.
 * Module-level to persist across requests in the same process.
 */
const store = new Map<string, StoredEntry>();

/**
 * Clean up expired entries.
 * Called lazily on get operations.
 */
function cleanupExpired(): void {
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (entry.expiresAt !== null && entry.expiresAt < now) {
      store.delete(key);
    }
  }
}

/**
 * Check if an entry is expired.
 */
function isExpired(entry: StoredEntry): boolean {
  return entry.expiresAt !== null && entry.expiresAt < Date.now();
}

// =============================================================================
// In-Memory Storage Backend Service
// =============================================================================

/**
 * In-memory storage backend service.
 *
 * Provides a StorageBackend implementation using an in-memory Map.
 * No configuration required - always succeeds.
 *
 * @example
 * ```typescript
 * const backend = yield* InMemoryStorageBackend;
 * ```
 */
export class InMemoryStorageBackend extends Context.Service<InMemoryStorageBackend>()(
  "InMemoryStorageBackend",
  {
    make: Effect.succeed({
      get: (key: string) =>
        Effect.gen(function* () {
          yield* Effect.logDebug("InMemoryStorage.get", {
            key,
            storeSize: store.size,
            storeKeys: [...store.keys()],
          });

          // Lazy cleanup on read
          cleanupExpired();

          const entry = store.get(key);
          if (!entry || isExpired(entry)) {
            yield* Effect.logDebug("InMemoryStorage.get", {
              key,
              status: "notFoundOrExpired",
            });
            store.delete(key);
            return null;
          }
          yield* Effect.logDebug("InMemoryStorage.get", {
            key,
            status: "found",
            valueSize: entry.value.length,
          });
          return entry.value;
        }),

      set: (key: string, value: string, options?: SetOptions) =>
        Effect.gen(function* () {
          yield* Effect.logDebug("InMemoryStorage.set", {
            key,
            valueSize: value.length,
          });

          const expiresAt = options?.ttlSeconds
            ? Date.now() + options.ttlSeconds * 1000
            : null;

          store.set(key, { value, expiresAt });
          yield* Effect.logDebug("InMemoryStorage.set", {
            key,
            storeSizeAfter: store.size,
          });
        }),

      delete: (key: string) =>
        Effect.gen(function* () {
          yield* Effect.logDebug("InMemoryStorage.delete", { key });
          store.delete(key);
        }),
    } satisfies StorageBackendService),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
