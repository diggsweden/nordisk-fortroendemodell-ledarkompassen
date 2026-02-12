/**
 * Storage backend service interface and provider selection.
 *
 * This module defines the StorageBackend interface and provides
 * the selection layer that picks the appropriate implementation
 * based on environment configuration:
 * - VALKEY_HOST set: ValkeyStorageBackend (production)
 * - VALKEY_HOST absent: InMemoryStorageBackend (development)
 *
 * Connection failures are fatal (not silently degraded to in-memory).
 */
import "server-only";

import { Config, Context, Effect, Layer } from "effect";
import type { StorageError } from "../errors";
import { InMemoryStorageBackend } from "./InMemoryStorageBackend";
import { ValkeyStorageBackend } from "./ValkeyStorageBackend";

// =============================================================================
// Types
// =============================================================================

/**
 * Options for set operations.
 */
export type SetOptions = {
  /** Time-to-live in seconds. If not provided, key does not expire. */
  ttlSeconds?: number;
};

/**
 * Storage backend interface for key-value operations.
 */
export type StorageBackendService = {
  /**
   * Get a value by key.
   *
   * @param key - The key to retrieve
   * @returns Effect yielding the value as string, or null if not found
   */
  readonly get: (key: string) => Effect.Effect<string | null, StorageError>;

  /**
   * Set a value with optional TTL.
   *
   * @param key - The key to set
   * @param value - The value to store (should be a string, typically JSON)
   * @param options - Optional settings including TTL
   * @returns Effect that completes when the value is stored
   */
  readonly set: (
    key: string,
    value: string,
    options?: SetOptions,
  ) => Effect.Effect<void, StorageError>;

  /**
   * Delete a key.
   *
   * @param key - The key to delete
   * @returns Effect that completes when the key is deleted
   */
  readonly delete: (key: string) => Effect.Effect<void, StorageError>;
};

// =============================================================================
// Service Tag
// =============================================================================

/**
 * Storage backend service tag for dependency injection.
 *
 * Use this to depend on storage without knowing the implementation.
 * The actual backend (Valkey or in-memory) is provided via layers.
 */
export class StorageBackend extends Context.Tag("StorageBackend")<
  StorageBackend,
  StorageBackendService
>() {}

// =============================================================================
// Provider Selection Layer
// =============================================================================

/**
 * Layer that provides StorageBackend based on environment configuration.
 *
 * Reads VALKEY_HOST from environment:
 * - If set: uses ValkeyStorageBackend (connection failures are fatal)
 * - If absent: uses InMemoryStorageBackend (development fallback)
 *
 * Follows the same pattern as AIProviderLayer for provider selection.
 */
export const StorageBackendLayer = Layer.unwrapEffect(
  Effect.gen(function* () {
    const valkeyHost = yield* Config.string("VALKEY_HOST").pipe(Config.option);

    if (valkeyHost._tag === "Some") {
      yield* Effect.log(`StorageBackend: Valkey (host: ${valkeyHost.value})`);
      return Layer.effect(StorageBackend, ValkeyStorageBackend).pipe(
        Layer.provide(ValkeyStorageBackend.Default),
      );
    }

    yield* Effect.log("StorageBackend: InMemory");
    return Layer.effect(StorageBackend, InMemoryStorageBackend).pipe(
      Layer.provide(InMemoryStorageBackend.Default),
    );
  }),
);
