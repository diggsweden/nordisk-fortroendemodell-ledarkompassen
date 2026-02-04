/**
 * Form-level type definitions.
 *
 * These types define the structure for complete form definitions
 * including AI configuration and tool settings.
 */

import type { SystemModelMessage } from "ai";
import type React from "react";
import type { z } from "zod";
import type { SupportedLocale } from "@/i18n/routing";
import type { AnalysisToolName } from "@/lib/effect/services/AnalysisToolRegistry";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";

/**
 * Shared value type for all form fields.
 * Covers the common data types used in form inputs.
 */
export type FieldValue = string | string[] | boolean | number;

/**
 * Tool name for AI tools available to the form.
 *
 * This is a simple string identifier - tool metadata (descriptions, schemas)
 * is loaded from the ToolRegistry service.
 *
 * @example
 * ```typescript
 * tools: ['editFields', 'highlightFields', 'searchKnowledge']
 * ```
 */
export type AIToolConfiguration = string;

/**
 * AI configuration for a form.
 *
 * Defines how the AI assistant behaves when helping users
 * fill out this form.
 */
export type AIConfiguration = {
  /**
   * System prompt messages for the AI assistant.
   *
   * Each message represents a logical section of the system context.
   * The AI SDK supports multiple system messages for structured prompts.
   */
  systemPrompt: SystemModelMessage[];
  /** Available AI tools */
  tools?: AIToolConfiguration[];
  /** Maximum tokens for AI responses */
  maxTokens?: number;
  /** Temperature for AI responses (0-1) */
  temperature?: number;
};

/**
 * Analysis configuration for generating structured reports from form submissions.
 *
 * Forms with this configuration can generate AI-powered analysis reports
 * that are stored temporarily and rendered with a form-specific component.
 *
 * @template TReport - The type of the analysis report (inferred from reportSchema)
 *
 * @example
 * ```typescript
 * analysisConfiguration: {
 *   systemPrompt: "Analyze the following AI system data for compliance...",
 *   reportSchema: analysisReportSchema,
 *   ReportComponent: AIRiskAssessmentReport,
 *   temperature: 0.3,
 * }
 * ```
 */
export type AnalysisConfiguration<TReport = unknown> = {
  /**
   * System prompt for analysis.
   *
   * This is a single string (not an array of messages) that instructs the AI
   * on how to analyze the form data and generate the report.
   */
  systemPrompt: string;
  /**
   * Zod schema for the structured analysis output.
   *
   * The AI will generate output conforming to this schema.
   * Use `.describe()` on fields to guide the AI's output.
   */
  reportSchema: z.ZodType<TReport>;
  /**
   * React component for rendering the analysis report.
   *
   * Should be a server component that receives the report and sources as props.
   * Each form provides its own renderer for domain-specific reports.
   * Sources are the documents retrieved during analysis for citation correlation.
   */
  ReportComponent: React.ComponentType<{
    report: TReport;
    sources: SourceDocument[];
    locale?: string;
  }>;
  /**
   * Override the AI model for analysis (defaults to OPENAI_OBJECT_MODEL).
   */
  model?: string;
  /**
   * Analysis tools to enable during report generation.
   *
   * Tools can be called by the AI during structured output generation
   * to gather information (e.g., searchKnowledge for citations).
   * Type-safe: only tool names from AnalysisToolRegistry are valid.
   */
  tools?: AnalysisToolName[];
  /**
   * Temperature for analysis generation (0-1).
   * Lower values (0.2-0.4) produce more consistent, structured output.
   * @default 0.3
   */
  temperature?: number;
  /**
   * Maximum tokens for the analysis response.
   */
  maxTokens?: number;
};

/**
 * Messages object type for form-specific translations.
 * Uses a recursive structure to support nested keys.
 */

// biome-ignore lint/suspicious/noExplicitAny: Cba typing this right now.
export type Messages = Record<string, any>;

/**
 * Loader function for form messages.
 */
export type MessageLoader = () => Promise<{ default: Messages }>;

/**
 * Complete form definition with schema, AI configuration, and analysis.
 *
 * @template TSchema - The Zod object schema type
 * @template TReport - The analysis report type
 *
 * @example
 * ```typescript
 * const assessmentForm: Form<typeof assessmentSchema, AnalysisReport> = {
 *   schema: assessmentSchema,
 *   analysisConfiguration: {
 *     reportSchema: analysisReportSchema,
 *     ReportComponent: MyReportComponent, // Properly typed!
 *   },
 * };
 * ```
 */
export type Form<
  TSchema extends z.ZodObject<z.ZodRawShape> = z.ZodObject<z.ZodRawShape>,
  TReport = unknown,
> = {
  /** Unique form identifier (used in API routes) */
  id: string;
  /** i18n key for the form name */
  nameKey: string;
  /** i18n key for the form description */
  descriptionKey?: string;
  /** Zod schema defining the form fields */
  schema: TSchema;
  /** AI assistant configuration (for chat interactions) */
  aiConfiguration: AIConfiguration;
  /** Analysis configuration for generating structured reports */
  analysisConfiguration: AnalysisConfiguration<TReport>;
  /**
   * Message loaders keyed by locale.
   * Only global SupportedLocale keys are allowed, but not all are required.
   * Supported locales for this form are inferred from the keys present.
   */
  messages: Partial<Record<SupportedLocale, MessageLoader>>;
  /**
   * Suggested prompts for the AI chat, keyed by locale.
   * Common questions users might ask about this form.
   */
  suggestions?: Partial<Record<SupportedLocale, string[]>>;
};

/**
 * Get the supported locales from a form definition.
 */
export function getFormLocales(form: Form): string[] {
  return Object.keys(form.messages);
}

/**
 * Collection name suffix for RAG knowledge collections.
 * Must match the COLLECTION_SUFFIX in chroma/ingest.py
 */
const COLLECTION_SUFFIX = "-docs";

/**
 * Derive the ChromaDB collection name from a form ID.
 *
 * This is the single source of truth for collection naming.
 * The Python ingest script uses the same convention: {formId}-docs
 *
 * @param formId - The form's unique identifier
 * @returns The collection name for ChromaDB queries
 */
export function getKnowledgeCollection(formId: string): string {
  return `${formId}${COLLECTION_SUFFIX}`;
}

/**
 * Load messages for a specific locale from a form.
 *
 * @throws Error if the locale is not supported by the form
 */
export async function getMessages(
  form: Form,
  locale: string,
): Promise<Messages> {
  const loaders = form.messages as Record<string, MessageLoader | undefined>;
  const loader = loaders[locale];
  if (!loader) {
    throw new Error(`Form "${form.id}" does not support locale "${locale}"`);
  }
  const result = await loader();
  return result.default;
}

/**
 * Infer the data type from a Form definition.
 *
 * @example
 * ```typescript
 * type AssessmentData = FormData<typeof assessmentForm>;
 * // { systemName: string; systemDescription: string; ... }
 * ```
 */
export type FormData<F extends Form> =
  F extends Form<infer T, infer _R> ? z.infer<T> : never;

/**
 * Form state for tracking field values and AI interactions.
 */
export type FormFieldState = {
  /** Current field value */
  value: FieldValue;
  /** Whether the field is currently highlighted by AI */
  isHighlighted: boolean;
  /** Current AI suggestion for this field */
  suggestion?: {
    value: FieldValue;
    reason: string;
  };
  /** Validation error message (already translated) */
  error?: string;
};

/**
 * Registry of all field states in a form.
 */
export type FormFieldStates = Record<string, FormFieldState>;
