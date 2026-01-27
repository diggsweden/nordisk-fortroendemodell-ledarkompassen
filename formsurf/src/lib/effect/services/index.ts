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
 * - AppLayer: Composed layer for Effect.provide
 *
 * Internal modules (not exported):
 * - OpenAiProvider: Internal dependency of AIService
 * - OpenAiProviderLayer: Composed into AppLayer
 * - ToolRegistry: Internal dependency of AIService
 * - ToolRegistryLayer: Composed into AppLayer
 * - EmbeddingProvider: Internal dependency of ChromaProvider
 * - ChromaProvider: Internal dependency of FormKnowledgeService
 */

import { Layer } from 'effect';

// =============================================================================
// Public Service Exports
// =============================================================================

export { FormService } from './FormService';
export { AIService } from './AIService';
export {
  FormKnowledgeService,
  FormKnowledgeServiceLayer,
  FormKnowledgeServiceLive,
} from './FormKnowledgeService';

// =============================================================================
// Public Type Exports
// =============================================================================

export type { StreamChatParams, FieldStateRecord, PromptContext } from './types';
export type {
  KnowledgeMetadata,
  KnowledgeFile,
  SearchKnowledgeParams,
  SearchResult,
  IngestResult,
  IngestSummary,
} from './FormKnowledgeService';

// =============================================================================
// Provider Exports (for custom providers)
// =============================================================================

export { EmbeddingProvider, OpenAiEmbeddingLayer } from './EmbeddingProvider';
export { ChromaProvider, ChromaProviderLayer, ChromaProviderLive } from './ChromaProvider';

// =============================================================================
// Internal Imports (not re-exported)
// =============================================================================

import { FormService } from './FormService';
import { AIService } from './AIService';
import { OpenAiProviderLayer } from './OpenAiProvider';
import { ToolRegistryLayer } from './ToolRegistry';
import { FormKnowledgeServiceLayer } from './FormKnowledgeService';

// =============================================================================
// App Layer
// =============================================================================

/**
 * Composed layer providing all application services.
 *
 * Layer composition:
 * - FormService.Default: Standalone, no dependencies
 * - AIService.Default: Depends on OpenAiProvider and ToolRegistry
 * - FormKnowledgeServiceLayer: Depends on ChromaProvider (OpenAI embeddings by default)
 *
 * Error handling:
 * - ConfigError: Surfaces when OpenAiProviderLayer or OpenAiEmbeddingLayer fails
 *   (missing OPENAI_API_KEY, etc.)
 * - AIError: Surfaces from AIService.streamChat calls
 * - ChromaError: Surfaces from FormKnowledgeService operations
 *
 * @example
 * ```typescript
 * const program = Effect.gen(function* () {
 *   const form = yield* FormService.getById(formId);
 *   const stream = yield* AIService.streamChat({
 *     messages,
 *     systemPrompt,
 *     aiConfig: form.aiConfiguration,
 *   });
 *   return stream.toDataStreamResponse();
 * });
 *
 * const result = await program.pipe(
 *   Effect.provide(AppLayer),
 *   Effect.catchTag("ConfigError", handleConfigError),
 *   Effect.runPromise
 * );
 * ```
 */
export const AppLayer = Layer.mergeAll(
  FormService.Default,
  FormKnowledgeServiceLayer,
  AIService.Default.pipe(
    Layer.provide(OpenAiProviderLayer),
    Layer.provide(ToolRegistryLayer)
  )
);
