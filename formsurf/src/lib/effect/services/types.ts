/**
 * Shared types for Effect services.
 *
 * These types are used across FormService and AIService.
 */

import type { SystemModelMessage } from "ai";
import { Data } from "effect";
import type { z } from "zod";
import type { AIConfiguration, Form } from "@/forms/types";
import type { FieldState } from "@/hooks/types";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import type { AnalysisToolName } from "./AnalysisToolRegistry";
import type { SourceDocument } from "./FormKnowledgeService";

// =============================================================================
// Validated Tagged Types
// =============================================================================

/**
 * Messages that have been validated (by guardrails or storage validation).
 *
 * Produced by:
 * - ConversationService.loadOrCreate (validates on load)
 * - mergeToolOutputs (merges validated sources)
 * - ContextBudgetService.applyBudget (truncation preserves validation)
 *
 * Required by AIService.streamText — prevents unvalidated messages from
 * reaching the AI layer at compile time.
 */
export class ValidatedMessages extends Data.TaggedClass("ValidatedMessages")<{
  readonly messages: FormSurfUIMessage[];
}> {}

/**
 * System prompt that has been built from validated field state.
 *
 * Produced by FormService.buildPromptContext after field state passes
 * guardrails validation. Required by AIService.streamText.
 */
export class ValidatedSystemPrompt extends Data.TaggedClass(
  "ValidatedSystemPrompt",
)<{
  readonly systemPrompt: SystemModelMessage[];
}> {}

// =============================================================================
// Field State Types
// =============================================================================

/**
 * Field state record keyed by field name.
 */
export type FieldStateRecord = Record<string, FieldState>;

// =============================================================================
// Prompt Context Types
// =============================================================================

/**
 * Context for prompt building.
 */
export type PromptContext = {
  form: Form;
  fieldState: FieldStateRecord;
  currentStep?: number;
  locale: string;
};

/**
 * Context for standalone prompt building (no form fields).
 */
export type StandalonePromptContext = {
  form: Form;
  locale: string;
};

// =============================================================================
// AI Service Types
// =============================================================================

/**
 * Parameters for streaming AI chat responses.
 *
 * Requires ValidatedMessages and ValidatedSystemPrompt — the caller must
 * run guardrails validation and use validated conversation data to construct these.
 */
export type StreamTextParams = {
  /** Validated conversation messages */
  messages: ValidatedMessages;
  /** Validated system prompt built from guardrail-checked field state */
  systemPrompt: ValidatedSystemPrompt;
  /** AI configuration from form */
  aiConfig: AIConfiguration;
  /** Context for the AI service (passed to tools via experimental_context) */
  context?: Record<string, unknown>;
  abortSignal?: AbortSignal;
};

/**
 * Parameters for generating structured analysis objects.
 *
 * Uses AI SDK Output.object() for native structured output generation,
 * combined with tool calling (e.g. searchKnowledge) for RAG.
 * The caller is responsible for guardrails validation before calling generateAnalysisObject.
 */
export type GenerateAnalysisParams<T> = {
  /** Zod schema passed to Output.object() for validated structured output */
  schema: z.ZodType<T>;
  /** The prompt to generate from */
  prompt: string;
  /** Optional system prompt */
  systemPrompt?: string;
  /** Temperature (0-1), defaults to 0.3 for consistent structured output */
  temperature?: number;
  /** Maximum tokens for the response */
  maxTokens?: number;
  /** Active tools for analysis generation (filters AnalysisToolRegistry tools) */
  activeTools?: AnalysisToolName[];
  /** Context passed to tools via experimental_context (e.g., knowledgeCollection, locale) */
  context?: Record<string, string>;
};

/**
 * Result from generating a structured analysis object.
 *
 * Contains both the generated output and collected source documents
 * from searchKnowledge tool calls for citation correlation.
 */
export type GenerateAnalysisResult<T> = {
  /** The generated structured output */
  output: T;
  /** Source documents from searchKnowledge tool calls for citation correlation */
  sources: SourceDocument[];
};

// Re-export types that are commonly used with services
export type { Form, AIConfiguration };
