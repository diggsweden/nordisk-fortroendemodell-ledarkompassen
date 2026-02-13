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
import { AIProviderConfigLayer } from "./AIProviderConfig";
import { AIService } from "./AIService";
import { AnalysisStorageService } from "./AnalysisStorageService";
import { ContextBudgetService } from "./ContextBudgetService";
import { ConversationService } from "./ConversationService";
import { FileStorageService } from "./FileStorageService";
import { FormKnowledgeService } from "./FormKnowledgeService";
import { FormService } from "./FormService";
import { GuardrailsService } from "./GuardrailsService";
import { StorageBackendLayer } from "./StorageBackend";

/**
 * Composed application layer for all Effect services.
 *
 * Each service declares its own `dependencies` in its Effect.Service()
 * definition, so most wiring is automatic. Layers provided via
 * `provideMerge`/`provide` below are either:
 *
 * - **Infrastructure layers** (`StorageBackendLayer`, `AIProviderConfigLayer`)
 *   that are Context.Tag-based selection layers, not Effect.Service classes.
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
  FormService.Default,
  AIService.Default,
  AnalysisStorageService.Default,
  ConversationService.Default,
  ContextBudgetService.Default,
  GuardrailsService.Default,
).pipe(
  Layer.provideMerge(FormKnowledgeService.Default),
  Layer.provideMerge(FileStorageService.Default),
  Layer.provideMerge(StorageBackendLayer),
  Layer.provide(AIProviderConfigLayer),
);
