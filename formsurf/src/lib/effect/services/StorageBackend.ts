/**
 * Storage backend service interface for key-value operations.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 *
 * This service defines the interface for storage operations.
 * Implementations are provided via layers:
 * - ValkeyStorageBackend: Production (Valkey/Redis)
 * - InMemoryStorageBackend: Development
 *
 * The actual implementation is selected at layer composition time.
 */

import { Context, type Effect } from "effect";
import type { StorageError } from "../errors";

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
