/**
 * DIAGNOSTIC layers for the HCC "analysis uses only one source" ticket.
 *
 * TEMPORARY investigation tooling — delete or promote to eval infrastructure
 * once the ticket is resolved.
 *
 * Everything here wires REAL project services (FormKnowledgeService,
 * RetrievalService) against a real local ChromaDB. No project logic is
 * mocked. The only substitutable boundary is the embedding vendor:
 *
 * - MISTRAL_API_KEY present → ChromaProvider.Default, i.e. production-identical
 *   Mistral embeddings (providerName "mistral").
 * - MISTRAL_API_KEY absent  → local ONNX embedder (DefaultEmbeddingFunction,
 *   the same one the existing Tier-1 integration tests use). All code paths
 *   are identical; only score magnitudes are indicative rather than
 *   production-accurate.
 *
 * The provider name doubles as the reindex trigger: adding the key later
 * makes ingestFormKnowledge detect a provider change and cleanly re-embed.
 */
import { DefaultEmbeddingFunction } from "@chroma-core/default-embed";
import { ChromaClient } from "chromadb";
import { Layer } from "effect";

import { AIProviderConfigLayer } from "@/lib/effect/services/AIProviderConfig";
import { ChromaProvider } from "@/lib/effect/services/ChromaProvider";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";

export const HAS_MISTRAL_KEY = Boolean(process.env.MISTRAL_API_KEY);

const CHROMA_HOST = process.env.CHROMA_HOST ?? "localhost";
const CHROMA_PORT = Number(process.env.CHROMA_PORT ?? "8000");

/**
 * ChromaProvider for keyless runs: real client, local ONNX embeddings.
 * providerName is deliberately distinct so diag collections never collide
 * with dev ("mistral") or test collections.
 */
const LocalChromaLayer = Layer.succeed(ChromaProvider, {
  client: new ChromaClient({
    host: CHROMA_HOST,
    port: CHROMA_PORT,
    ssl: false,
  }),
  embeddingFunction: new DefaultEmbeddingFunction(),
  providerName: "diag-local",
} as unknown as ChromaProvider);

const DiagChromaLayer = HAS_MISTRAL_KEY
  ? ChromaProvider.Default.pipe(Layer.provide(AIProviderConfigLayer))
  : LocalChromaLayer;

/**
 * Real retrieval stack. provideMerge keeps FormKnowledgeService and
 * ChromaProvider visible to the tests (for ingestion and raw-distance probes).
 */
export const DiagRetrievalLayer = RetrievalService.Default.pipe(
  Layer.provideMerge(FormKnowledgeService.Default),
  Layer.provideMerge(DiagChromaLayer),
);

/** Real GenerationService (requires MISTRAL_API_KEY) for end-to-end runs. */
export const RealGenerationLayer = GenerationService.Default.pipe(
  Layer.provide(AIProviderConfigLayer),
);
