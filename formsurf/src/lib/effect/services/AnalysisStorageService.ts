/**
 * Analysis storage service for persisting form analysis results.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 *
 * This service handles analysis-specific concerns:
 * - UUID generation for result identifiers
 * - Key prefixing and TTL configuration
 * - Data structure (StoredAnalysis) serialization
 *
 * The actual storage backend (Valkey or in-memory) is injected via
 * the StorageBackend dependency.
 */

import { Effect } from "effect";

import { NotFoundError, type StorageError } from "../errors";
import type { SourceDocument } from "./FormKnowledgeService";
import { StorageBackend, type StorageBackendService } from "./StorageBackend";

// =============================================================================
// Constants
// =============================================================================

/**
 * Key prefix for analysis results.
 */
const ANALYSIS_KEY_PREFIX = "analysis:";

/**
 * Default TTL for analysis results (1 hour in seconds).
 */
const ANALYSIS_TTL_SECONDS = 3600;

// =============================================================================
// Types
// =============================================================================

/**
 * Data structure for stored analysis results.
 *
 * Includes sources array from searchKnowledge tool calls
 * for citation correlation in the frontend.
 */
export type StoredAnalysis = {
  uuid: string;
  formId: string;
  report: unknown;
  /** Source documents from searchKnowledge tool calls for citation correlation */
  sources: SourceDocument[];
  createdAt: string;
  expiresAt: string;
};

/**
 * Input for storing a new analysis result.
 */
export type StoreAnalysisInput = {
  formId: string;
  report: unknown;
  /** Source documents from searchKnowledge tool calls */
  sources: SourceDocument[];
};

// =============================================================================
// Service Implementation
// =============================================================================

/**
 * Create the AnalysisStorageService implementation.
 *
 * Takes a StorageBackend and returns the service methods.
 */
const makeService = (storage: StorageBackendService) => ({
  /**
   * Store an analysis result.
   *
   * Generates a UUID, stores the result with metadata, and returns the UUID.
   *
   * @param input - The analysis data to store
   * @returns Effect yielding the generated UUID
   */
  store: (input: StoreAnalysisInput): Effect.Effect<string, StorageError> =>
    Effect.gen(function* () {
      const uuid = crypto.randomUUID();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + ANALYSIS_TTL_SECONDS * 1000);

      const data: StoredAnalysis = {
        uuid,
        formId: input.formId,
        report: input.report,
        sources: input.sources,
        createdAt: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
      };

      const key = `${ANALYSIS_KEY_PREFIX}${uuid}`;

      console.log("[AnalysisStorageService.store] Storing with key:", key);
      console.log(
        "[AnalysisStorageService.store] Data size:",
        JSON.stringify(data).length,
        "bytes",
      );

      yield* storage.set(key, JSON.stringify(data), {
        ttlSeconds: ANALYSIS_TTL_SECONDS,
      });

      console.log("[AnalysisStorageService.store] Store complete");
      return uuid;
    }),

  /**
   * Retrieve an analysis result by UUID.
   *
   * @param uuid - The UUID of the analysis to retrieve
   * @returns Effect yielding the stored analysis or NotFoundError
   */
  get: (
    uuid: string,
  ): Effect.Effect<StoredAnalysis, NotFoundError | StorageError> =>
    Effect.gen(function* () {
      const key = `${ANALYSIS_KEY_PREFIX}${uuid}`;
      console.log("[AnalysisStorageService.get] Fetching with key:", key);

      const result = yield* storage.get(key);
      console.log(
        "[AnalysisStorageService.get] Result:",
        result ? `${result.length} bytes` : "null",
      );

      if (result === null) {
        console.log(
          "[AnalysisStorageService.get] Not found, returning NotFoundError",
        );
        return yield* new NotFoundError({
          resource: "Analysis",
          id: uuid,
        });
      }

      console.log("[AnalysisStorageService.get] Parsing and returning data");
      return JSON.parse(result) as StoredAnalysis;
    }),
});

// =============================================================================
// Analysis Storage Service
// =============================================================================

/**
 * Service for storing and retrieving analysis results.
 *
 * Provides typed access to analysis storage with automatic TTL handling.
 * Depends on StorageBackend for actual persistence.
 *
 * @example
 * ```typescript
 * const uuid = yield* AnalysisStorageService.store({
 *   formId: "ai-risk-assessment",
 *   report: analysisResult,
 * });
 *
 * const result = yield* AnalysisStorageService.get(uuid);
 * ```
 */
export class AnalysisStorageService extends Effect.Service<AnalysisStorageService>()(
  "AnalysisStorageService",
  {
    accessors: true,
    effect: Effect.gen(function* () {
      const storage = yield* StorageBackend;
      return makeService(storage);
    }),
  },
) {}
