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
 * - MISTRAL_API_KEY present → ChromaProvider.layer, i.e. production-identical
 *   Mistral embeddings (providerName "mistral").
 * - MISTRAL_API_KEY absent  → local ONNX embedder (DefaultEmbeddingFunction,
 *   the same one the existing Tier-1 integration tests use). All code paths
 *   are identical; only score magnitudes are indicative rather than
 *   production-accurate.
 *
 * The provider name doubles as the reindex trigger: adding the key later
 * makes ingestFormKnowledge detect a provider change and cleanly re-embed.
 */
import { createOpenAI } from "@ai-sdk/openai";
import { DefaultEmbeddingFunction } from "@chroma-core/default-embed";
import { type LanguageModelMiddleware, wrapLanguageModel } from "ai";
import { ChromaClient } from "chromadb";
import { ConfigProvider, type Context, Duration, Layer } from "effect";

import { AIProvider } from "@/lib/effect/services/AIProvider";
import {
  AIProviderConfig,
  AIProviderConfigLayer,
} from "@/lib/effect/services/AIProviderConfig";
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
} as unknown as Context.Service.Shape<typeof ChromaProvider>);

const DiagChromaLayer = HAS_MISTRAL_KEY
  ? ChromaProvider.layer.pipe(Layer.provide(AIProviderConfigLayer))
  : LocalChromaLayer;

/**
 * Config read from the live `process.env`. Effect 4's default provider copies
 * the env once, on the first Config read in the process, so a later
 * `vi.stubEnv` of HCG_ANALYSIS_STRATEGY or HCG_ANALYSIS_GUARDS never reaches
 * `analyze` and both arms of a strategy or guards comparison run the same.
 */
const LiveEnvConfigLayer = ConfigProvider.layer(
  ConfigProvider.fromEnvRecord(process.env),
);

/**
 * Real retrieval stack. provideMerge keeps FormKnowledgeService and
 * ChromaProvider visible to the tests (for ingestion and raw-distance probes),
 * and the live-env ConfigProvider in effect for whatever runs on top.
 */
export const DiagRetrievalLayer = RetrievalService.layer.pipe(
  Layer.provideMerge(FormKnowledgeService.layer),
  Layer.provideMerge(DiagChromaLayer),
  Layer.provideMerge(LiveEnvConfigLayer),
);

/** Real GenerationService (requires MISTRAL_API_KEY) for end-to-end runs. */
export const RealGenerationLayer = GenerationService.layer.pipe(
  Layer.provide(AIProviderConfigLayer),
);

/**
 * The real GenerationService on another Mistral model, for running one role
 * (the review-verdicts judge) on a model other than the writer's.
 * MISTRAL_MODEL_NAME cannot do that from the shell: `.env.test` wins over
 * it, and it would move the writer too.
 */
export const mistralGenerationLayer = (modelId: string) =>
  RealGenerationLayer.pipe(
    Layer.provide(
      ConfigProvider.layer(
        ConfigProvider.fromEnvRecord({
          ...process.env,
          MISTRAL_MODEL_NAME: modelId,
        }),
      ),
    ),
  );

// =============================================================================
// The grader
// =============================================================================

/**
 * The model that grades saved reports (hcg-tone-rejudge). Not the writer's
 * model: on sentence kinds the reviewer's brief was not developed on, the
 * brief was right in about three verdicts of four on mistral-large-2512 and
 * in 41 of 42 on Large 4, in Swedish and Norwegian alike (review-verdicts,
 * 10.12). A dated id, so the grader cannot drift; `EVAL_JUDGE_MODEL` swaps
 * it. Large 4 takes about 14 s per string, so it grades after the fact and
 * in parts; the pipeline's own reviewer stays on the writer's model.
 */
export const EVAL_JUDGE_MODEL =
  process.env.EVAL_JUDGE_MODEL ?? "mistral-large-4-0";
export const EVAL_JUDGE_LABEL = `mistral/${EVAL_JUDGE_MODEL}`;
export const EvalJudgeLayer = mistralGenerationLayer(EVAL_JUDGE_MODEL);
/** Large 4 always reasons: one part of a report takes minutes, not seconds. */
export const EVAL_JUDGE_TIMEOUT = Duration.minutes(
  Number(process.env.EVAL_JUDGE_TIMEOUT_MIN ?? "20"),
);

// =============================================================================
// Candidate generator for bake-offs
// =============================================================================

/**
 * `EVAL_GENERATION_PROVIDER=evroc` swaps the analysis writer for an
 * OpenAI-compatible chat model served at EVROC_BASE_URL (EVROC_API_KEY,
 * EVROC_MODEL_NAME); anything else keeps the production Mistral provider.
 * Retrieval (embeddings) and the rubric judge stay on Mistral either way, so
 * a run compares writers only.
 */
const EVAL_PROVIDER = process.env.EVAL_GENERATION_PROVIDER ?? "mistral";

export const EVAL_GENERATOR_LABEL =
  EVAL_PROVIDER === "evroc"
    ? `evroc/${process.env.EVROC_MODEL_NAME ?? "?"}`
    : `mistral/${process.env.MISTRAL_MODEL_NAME ?? "mistral-large-latest"}`;

/**
 * Some evroc models are served with few concurrent slots: under our eight
 * parallel principle calls, requests queue past the gateway's ~130 s limit and
 * come back as "Gateway Time-out". `EVROC_MAX_CONCURRENCY` caps in-flight
 * calls to the candidate so quality can still be measured (latency then is
 * not comparable).
 */
function limitConcurrency(max: number): LanguageModelMiddleware {
  let active = 0;
  const waiting: Array<() => void> = [];
  const acquire = () =>
    new Promise<void>((resolve) => {
      if (active < max) {
        active++;
        resolve();
      } else {
        waiting.push(() => {
          active++;
          resolve();
        });
      }
    });
  const release = () => {
    active--;
    waiting.shift()?.();
  };
  return {
    specificationVersion: "v3",
    wrapGenerate: async ({ doGenerate }) => {
      await acquire();
      try {
        return await doGenerate();
      } finally {
        release();
      }
    },
  };
}

const EvrocGenerationLayer = Layer.suspend(() => {
  const modelId = process.env.EVROC_MODEL_NAME;
  const apiKey = process.env.EVROC_API_KEY;
  if (!modelId || !apiKey) {
    throw new Error(
      "EVAL_GENERATION_PROVIDER=evroc needs EVROC_MODEL_NAME and EVROC_API_KEY",
    );
  }
  const evroc = createOpenAI({
    apiKey,
    baseURL: process.env.EVROC_BASE_URL ?? "https://models.think.evroc.com/v1",
  });
  const maxConcurrency = Number(process.env.EVROC_MAX_CONCURRENCY ?? "0");
  const model = evroc.chat(modelId);
  const languageModel =
    maxConcurrency > 0
      ? wrapLanguageModel({
          model,
          middleware: limitConcurrency(maxConcurrency),
        })
      : model;
  return GenerationService.layerWithoutDependencies.pipe(
    Layer.provide(
      Layer.succeed(AIProvider, {
        languageModel,
        modelId,
      }),
    ),
    Layer.provide(
      Layer.succeed(AIProviderConfig, { providerName: "openai" as const }),
    ),
  );
});

/** The writer under evaluation: the candidate when one is configured, else production Mistral. */
export const EvalGenerationLayer =
  EVAL_PROVIDER === "evroc" ? EvrocGenerationLayer : RealGenerationLayer;
