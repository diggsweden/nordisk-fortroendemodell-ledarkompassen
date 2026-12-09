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
import { PdfPrintService } from "./PdfPrintService";
import { RetrievalService } from "./RetrievalService";
import { StorageBackendLayer } from "./StorageBackend";

/**
 * Composed application layer for all Effect services.
 *
 * Each service provides its own dependencies in its static `layer`, so most
 * wiring is automatic. Layers provided via
 * `provideMerge`/`provide` below are either:
 *
 * - **Infrastructure layers** (`StorageBackendLayer`, `AIProviderConfigLayer`)
 *   that select an implementation at runtime, not service classes with a
 *   static `layer`.
 *   These stay at the composition root so tests can override them.
 * - **Cross-dependency layers** (`FormKnowledgeService`, `FileStorageService`)
 *   consumed by services within the mergeAll that can't resolve each other.
 *
 * @example
 * ```typescript
 * const result = await Effect.runPromise(
 *   program.pipe(Effect.provide(AppLayer))
 * );
 * ```
 */
export const AppLayer = Layer.mergeAll(
  FormService.layer,
  AIService.layer,
  AnalysisStorageService.layer,
  ConversationService.layer,
  ContextBudgetService.layer,
  GuardrailsService.layer,
  FileStorageService.layer,
  RetrievalService.layer,
  GenerationService.layer,
  CitationService.layer,
  PdfPrintService.layer,
).pipe(
  Layer.provideMerge(FormKnowledgeService.layer),
  Layer.provideMerge(ChromaProvider.layer),
  Layer.provideMerge(StorageBackendLayer),
  Layer.provideMerge(AIProviderLayer),
  Layer.provide(AIProviderConfigLayer),
);
