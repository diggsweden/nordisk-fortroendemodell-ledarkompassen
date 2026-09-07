/**
 * Shared types for the analysis pipeline.
 *
 * Used by RetrievalService, GenerationService, CitationService,
 * research agents, and form-owned analyze functions.
 */
import "server-only";

import type { Duration } from "effect";
import type { z } from "zod";
import type { FieldValue } from "@/forms/types";
import type { TelemetryContext } from "@/lib/observability/ai-telemetry";
import type {
  AIError,
  ChromaConnectionError,
  ChromaQueryError,
  CitationValidationError,
} from "../errors";
import type { AnalysisSubmission } from "./analysis-submission";
import type { SourceDocument } from "./FormKnowledgeService";

// =============================================================================
// Retrieval Types
// =============================================================================

/**
 * Configuration for retrieval operations.
 * Passed per-call to RetrievalService methods.
 */
export type RetrievalConfig = {
  /** Maximum results to return. Default 5. */
  readonly maxResults?: number;
  /** Enable Mistral rerank post-retrieval. Default false. */
  readonly rerank?: boolean;
  /** Ensure all source documents are represented. Default 'none'. */
  readonly coverage?: "none" | "best-effort";
  /** Minimum relevance score threshold. Default 0.3. */
  readonly minRelevance?: number;
};

/**
 * Metadata for a document in the knowledge base.
 */
export type DocumentInfo = {
  readonly filename: string;
  readonly title: string;
  readonly url: string | null;
  readonly chunkCount: number;
};

/**
 * A heading entry in a document outline.
 */
export type OutlineEntry = {
  readonly level: number;
  readonly text: string;
};

/**
 * Structure of a document's headings.
 */
export type DocumentOutline = {
  readonly filename: string;
  readonly title: string;
  readonly headings: readonly OutlineEntry[];
};

// =============================================================================
// Analysis Pipeline Types
// =============================================================================

/**
 * Input provided to a form's analyze function.
 */
export type AnalysisInput = {
  /** Validated form submission data */
  readonly formData: Record<string, FieldValue>;
  /** Pre-built analysis prompt with formatted form data */
  readonly prompt: string;
  /**
   * The same submission split per section, so a pipeline can show one
   * section's answers at a time. Optional: inputs built by hand (tests,
   * evals) may carry only `prompt`.
   */
  readonly submission?: AnalysisSubmission;
  /** Current locale */
  readonly locale: string;
  /** ChromaDB collection name for this form's knowledge base */
  readonly knowledgeCollection: string;
};

/**
 * Output from a form's analyze function.
 */
export type AnalysisResult<T> = {
  readonly report: T;
  readonly sources: readonly SourceDocument[];
};

/**
 * Union of errors that an analyze function can produce.
 */
export type AnalysisError =
  | AIError
  | ChromaQueryError
  | ChromaConnectionError
  | CitationValidationError;

// =============================================================================
// Research Agent Types
// =============================================================================

/**
 * Configuration for the prebuilt research agent.
 */
export type ResearchAgentConfig = {
  /** ChromaDB collection to search */
  readonly collection: string;
  /** Locale for language-specific content */
  readonly locale: string;
  /** Override the default research system prompt */
  readonly systemPrompt?: string;
  /** Retrieval config for searches */
  readonly retrieval?: RetrievalConfig;
  /** Maximum agent steps. Default 10. */
  readonly maxSteps?: number;
};

/**
 * Result from the research agent.
 */
export type ResearchResult = {
  /** Condensed research findings */
  readonly brief: string;
  /** All retrieved source documents with citation indexes */
  readonly sources: readonly SourceDocument[];
};

// =============================================================================
// RetrievalService.research() Types
// =============================================================================

/** One tagged query fed into RetrievalService.research(). */
export type ResearchQuery = { readonly text: string; readonly tag: string };

/** A SourceDocument annotated with the tag(s) whose brief it was packed into. */
export type ConsumedSource = SourceDocument & {
  readonly tags: readonly string[];
};

/**
 * Output of RetrievalService.research(): a fused, budget-packed brief with
 * exact source attribution.
 */
export type ResearchOutput = {
  readonly brief: string;
  readonly briefByTag: Readonly<Record<string, string>>;
  /** Exactly the chunks inside `brief`, index = packed order. */
  readonly sources: readonly ConsumedSource[];
  readonly stats: {
    readonly candidates: number;
    readonly packed: number;
    readonly distinctDocs: number;
    readonly truncatedCandidates: number;
  };
};

// =============================================================================
// Generation Types
// =============================================================================

/**
 * Parameters for generating a structured object.
 */
export type GenerateObjectParams<T> = {
  readonly schema: z.ZodType<T>;
  readonly prompt: string;
  readonly system?: string;
  readonly temperature?: number;
  readonly maxTokens?: number;
  /**
   * Identifies this generation in traces as `gen_ai.agent.name`. Without it
   * the model calls of a parallel fan-out are indistinguishable.
   */
  readonly functionId?: string;
  /**
   * Computed labels emitted as `ai.settings.context.*` — e.g. which compliance
   * area or roadmap timeframe this call covers. Never user-derived content.
   */
  readonly telemetryContext?: TelemetryContext;
  /**
   * How long one attempt may take. A provider that accepts a request and then
   * goes quiet would otherwise hold the analysis open indefinitely — one such
   * stall took a report from 48 s to 638 s. A timed-out attempt is retried
   * like any other transient failure.
   */
  readonly timeout?: Duration.DurationInput;
};
