/**
 * Shared types for Effect services.
 *
 * These types are used across FormService and AIService.
 */

import type { ModelMessage, SystemModelMessage } from "ai";
import type { z } from "zod";
import type { AIConfiguration, Form } from "@/forms/types";
import type { FieldState } from "@/hooks/types";
import type { AnalysisToolName } from "./AnalysisToolRegistry";
import type { SourceDocument } from "./FormKnowledgeService";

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

// =============================================================================
// AI Service Types
// =============================================================================

/**
 * Parameters for streaming AI chat responses.
 *
 * The caller is responsible for guardrails validation before calling streamText.
 */
export type StreamTextParams = {
  /** Conversation messages */
  messages: ModelMessage[];
  /** System prompt messages with form context */
  systemPrompt: SystemModelMessage[];
  /** AI configuration from form */
  aiConfig: AIConfiguration;
  /** Context for the AI service (passed to tools via experimental_context) */
  context?: Record<string, unknown>;
  abortSignal?: AbortSignal;
};

/**
 * Parameters for generating structured analysis objects.
 *
 * The caller is responsible for guardrails validation before calling generateAnalysisObject.
 */
export type GenerateAnalysisParams<T> = {
  /** Zod schema for the output structure */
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
