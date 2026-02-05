/**
 * Effect services index - public exports and layer composition.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 *
 * This module exports:
 * - FormService: Form loading and prompt building
 * - AIService: AI chat streaming and tool management
 * - FormKnowledgeService: RAG knowledge base operations
 * - AnalysisStorageService: Analysis result storage
 * - GuardrailsService: Content moderation with configurable guardrails
 * - ConversationService: Server-side conversation state management
 * - ContextBudgetService: Token budget management for AI requests
 * - FileStorageService: File upload storage for chat attachments
 * - StorageBackend: Key-value storage abstraction
 * - AppLayer: Composed layer for Effect.provide
 *
 * Storage backend selection:
 * - Production (VALKEY_HOST set): ValkeyStorageBackendLayer
 * - Development (no VALKEY_HOST): InMemoryStorageBackendLayer
 */

import { Layer } from "effect";
import { AIService } from "./AIService";
import { AnalysisStorageService } from "./AnalysisStorageService";
import { ContextBudgetService } from "./ContextBudgetService";
import { ConversationService } from "./ConversationService";
import { FileStorageService } from "./FileStorageService";
import { FormKnowledgeService } from "./FormKnowledgeService";
import { FormService } from "./FormService";
import { GuardrailsService } from "./GuardrailsService";
import { InMemoryStorageBackendLayer } from "./InMemoryStorageBackend";
import { ValkeyStorageBackendLayer } from "./ValkeyStorageBackend";

/**
 * Select storage backend based on environment configuration.
 *
 * Uses Valkey when VALKEY_HOST is configured, otherwise falls back
 * to in-memory storage for development.
 */
const StorageBackendLayer = process.env.VALKEY_HOST
  ? ValkeyStorageBackendLayer
  : InMemoryStorageBackendLayer;

// Log which storage backend is being used
console.log(
  "[StorageBackend] Using:",
  process.env.VALKEY_HOST ? "Valkey" : "InMemory",
  process.env.VALKEY_HOST ? `(host: ${process.env.VALKEY_HOST})` : "",
);

/**
 * Analysis storage layer with backend dependency.
 */
const AnalysisStorageLayer = AnalysisStorageService.Default.pipe(
  Layer.provide(StorageBackendLayer),
);

/**
 * Conversation storage layer with backend dependency.
 */
const ConversationStorageLayer = ConversationService.Default.pipe(
  Layer.provide(StorageBackendLayer),
);

/**
 * Composed application layer for all Effect services.
 *
 * Use with Effect.provide to satisfy all service dependencies.
 *
 * @example
 * ```typescript
 * const result = await Effect.runPromise(
 *   program.pipe(Effect.provide(AppLayer))
 * );
 * ```
 */
export const AppLayer = Layer.mergeAll(
  FormService.Default,
  FormKnowledgeService.Default,
  AIService.Default,
  AnalysisStorageLayer,
  ConversationStorageLayer,
  ContextBudgetService.Default,
  GuardrailsService.Default,
  FileStorageService.Default,
);
