/**
 * Shared Effect Layer for integration tests.
 *
 * Wires real service implementations against test infrastructure:
 * - Valkey on port 6380 (from docker-compose.test.yml)
 * - ChromaDB on port 8001 (from docker-compose.test.yml)
 * - Mistral API (live, from MISTRAL_API_KEY)
 */
import { DefaultEmbeddingFunction } from "@chroma-core/default-embed";
import { ChromaClient } from "chromadb";
import { Layer } from "effect";

import { AIProviderConfigLayer } from "@/lib/effect/services/AIProviderConfig";
import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";
import { ChromaProvider } from "@/lib/effect/services/ChromaProvider";
import { CitationService } from "@/lib/effect/services/CitationService";
import { ContextBudgetService } from "@/lib/effect/services/ContextBudgetService";
import { ConversationService } from "@/lib/effect/services/ConversationService";
import { FileStorageService } from "@/lib/effect/services/FileStorageService";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import { GuardrailsService } from "@/lib/effect/services/GuardrailsService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";
import { StorageBackend } from "@/lib/effect/services/StorageBackend";
import { ValkeyStorageBackend } from "@/lib/effect/services/ValkeyStorageBackend";

// =============================================================================
// ChromaDB test layer
// =============================================================================

const CHROMA_HOST = process.env.CHROMA_HOST ?? "localhost";
const CHROMA_PORT = Number(process.env.CHROMA_PORT ?? "8001");

/**
 * ChromaProvider backed by test Docker instance.
 * Uses DefaultEmbeddingFunction (no API key needed) for Tier 1 tests.
 */
export const TestChromaLayer = Layer.succeed(ChromaProvider, {
  client: new ChromaClient({
    host: CHROMA_HOST,
    port: CHROMA_PORT,
    ssl: false,
  }),
  embeddingFunction: new DefaultEmbeddingFunction(),
  providerName: "mistral",
} as unknown as ChromaProvider);

// =============================================================================
// Valkey test layer
// =============================================================================

/**
 * StorageBackend backed by test Valkey instance (port 6380).
 * Matches production wiring: ValkeyStorageBackend -> StorageBackend.
 */
export const TestStorageLayer = Layer.effect(
  StorageBackend,
  ValkeyStorageBackend,
).pipe(Layer.provide(ValkeyStorageBackend.Default));

// =============================================================================
// AI config
// =============================================================================

/** AI provider config from environment (reads AI_PROVIDER). */
export const TestAIConfigLayer = AIProviderConfigLayer;

// =============================================================================
// Composite layers — mix and match per test tier
// =============================================================================

/** Tier 1: Storage services (ConversationService + AnalysisStorageService). */
export const StorageServicesLayer = Layer.mergeAll(
  ConversationService.Default,
  AnalysisStorageService.Default,
).pipe(Layer.provide(TestStorageLayer));

/** Tier 1: Retrieval services (RetrievalService + FormKnowledgeService + ChromaDB). */
export const RetrievalServicesLayer = RetrievalService.Default.pipe(
  Layer.provide(FormKnowledgeService.Default),
  Layer.provide(TestChromaLayer),
  Layer.provide(TestAIConfigLayer),
);

/** Tier 2: Generation services (requires MISTRAL_API_KEY). */
export const GenerationServicesLayer = GenerationService.Default.pipe(
  Layer.provide(TestAIConfigLayer),
);

/** Pure services (no external dependencies). */
export const CitationServicesLayer = CitationService.Default;
export const ContextBudgetLayer = ContextBudgetService.Default;
export const FileStorageLayer = FileStorageService.Default;

/** Tier 2: Guardrails (requires MISTRAL_API_KEY for moderation). */
export const GuardrailsLayer = GuardrailsService.Default;

// =============================================================================
// Full test layer — all services wired together
// =============================================================================

/**
 * Complete test layer with all services.
 * Requires Tier 1 (Docker) + Tier 2 (Mistral API key).
 */
export const FullTestLayer = Layer.mergeAll(
  ConversationService.Default,
  AnalysisStorageService.Default,
  GuardrailsService.Default,
  ContextBudgetService.Default,
  FileStorageService.Default,
  CitationService.Default,
  GenerationService.Default,
  RetrievalService.Default,
).pipe(
  Layer.provide(FormKnowledgeService.Default),
  Layer.provide(TestChromaLayer),
  Layer.provide(TestStorageLayer),
  Layer.provide(TestAIConfigLayer),
);
