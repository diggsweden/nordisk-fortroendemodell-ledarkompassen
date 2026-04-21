/**
 * Effect services index - public exports and layer composition.
 *
 * This module exports:
 * - AppLayer: Composed layer for Effect.provide
 *
 * All service selection and configuration is handled within individual
 * service modules (AIProvider, StorageBackend, etc).
 */
import "server-only";

import { Layer } from "effect";
import { AIProviderLayer } from "./AIProvider";
import { AIProviderConfigLayer } from "./AIProviderConfig";
import { AIService } from "./AIService";
import { AnalysisStorageService } from "./AnalysisStorageService";
import { ChromaProvider } from "./ChromaProvider";
import { CitationService } from "./CitationService";
import { ContextBudgetService } from "./ContextBudgetService";
import { ConversationService } from "./ConversationService";
import { FileStorageService } from "./FileStorageService";
import { FormKnowledgeService } from "./FormKnowledgeService";
import { FormService } from "./FormService";
import { GenerationService } from "./GenerationService";
import { GuardrailsService } from "./GuardrailsService";
import { RetrievalService } from "./RetrievalService";
import { StorageBackendLayer } from "./StorageBackend";

/**
 * Composed application layer for all Effect services.
 *
 * Services are merged, then shared dependencies are provided via
 * Layer.provideMerge (makes the dependency available AND includes
 * it in the output) or Layer.provide (satisfies without exposing).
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
  AIService.Default,
  AnalysisStorageService.Default,
  ConversationService.Default,
  ContextBudgetService.Default,
  GuardrailsService.Default,
  FileStorageService.Default,
  RetrievalService.Default,
  GenerationService.Default,
  CitationService.Default,
).pipe(
  Layer.provideMerge(FormKnowledgeService.Default),
  Layer.provideMerge(ChromaProvider.Default),
  Layer.provideMerge(StorageBackendLayer),
  Layer.provideMerge(AIProviderLayer),
  Layer.provide(AIProviderConfigLayer),
);
