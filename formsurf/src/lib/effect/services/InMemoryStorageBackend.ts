/**
 * In-memory storage backend implementation.
 *
 * Provides a StorageBackend implementation using an in-memory Map.
 * Useful for development and testing when Valkey is not available.
 *
 * Features:
 * - TTL support with automatic cleanup on access
 * - No external dependencies
 * - Data does not persist across restarts
 */
import "server-only";

import { Effect, Layer } from "effect";

import { type SetOptions, StorageBackend } from "./StorageBackend";

// =============================================================================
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
// In-Memory Storage Backend Layer
// =============================================================================

/**
 * Create the in-memory StorageBackend service.
 */
const makeService = () => ({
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
});

/**
 * In-memory storage backend layer.
 *
 * Provides a StorageBackend implementation using an in-memory Map.
 * No configuration required - always succeeds.
 *
 * @example
 * ```typescript
 * // Use in layer composition for development
 * const DevLayer = Layer.mergeAll(
 *   InMemoryStorageBackendLayer,
 *   // ... other layers
 * );
 * ```
 */
export const InMemoryStorageBackendLayer = Layer.succeed(
  StorageBackend,
  makeService(),
);
