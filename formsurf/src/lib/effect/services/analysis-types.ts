/**
 * Shared types for the analysis pipeline.
 *
 * Used by RetrievalService, GenerationService, CitationService,
 * research agents, and form-owned analyze functions.
 */
import "server-only";

import type { z } from "zod";
import type { FieldValue } from "@/forms/types";
import type {
  AIError,
  ChromaConnectionError,
  ChromaQueryError,
  CitationValidationError,
} from "../errors";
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
};

/**
 * Parameters for generating text with tool calling.
 */
export type GenerateTextParams = {
  readonly prompt: string;
  readonly system?: string;
  readonly tools?: Record<string, unknown>;
  readonly activeTools?: string[];
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly maxSteps?: number;
};
