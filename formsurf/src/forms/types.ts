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
 * Base analysis configuration used in the registry-compatible Form type.
 *
 * Uses `unknown` for report types to avoid variance issues when storing
 * different form types in a single registry.
 */
export type AnalysisConfigurationBase = {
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
  reportSchema: z.ZodType<unknown>;
  /**
   * React component for rendering the analysis report.
   *
   * At runtime, this receives the actual report type. The `unknown` typing
   * here allows storing any form in registries without variance errors.
   */
  ReportComponent: React.ComponentType<{
    // biome-ignore lint/suspicious/noExplicitAny: Required for variance - component receives typed report at runtime
    report: any;
    locale?: string;
    sources: SourceDocument[];
    createdAt: string;
  }>;
  /**
   * Override the AI model for analysis (defaults to OPENAI_OBJECT_MODEL).
   */
  model?: string;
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
  /**
   * AI tools available during analysis (e.g., for RAG searches).
   */
  tools?: AnalysisToolName[];
};

/**
 * Type-safe analysis configuration for use with `defineForm()`.
 *
 * This generic version validates that `ReportComponent` accepts props
 * matching the `reportSchema` output type.
 *
 * @template TReport - The type of the analysis report (inferred from reportSchema)
 *
 * @example
 * ```typescript
 * analysisConfiguration: {
 *   systemPrompt: "Analyze the following AI system data for compliance...",
 *   reportSchema: analysisReportSchema,
 *   ReportComponent: AIRiskAssessmentReport, // Must accept { report: AnalysisReport }
 *   temperature: 0.3,
 * }
 * ```
 */
export type AnalysisConfiguration<TReport> = {
  systemPrompt: string;
  reportSchema: z.ZodType<TReport>;
  ReportComponent: React.ComponentType<{
    report: TReport;
    locale: string;
    sources: SourceDocument[];
    createdAt: string;
  }>;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** AI tools available during analysis (e.g., for RAG searches). */
  tools?: AnalysisToolName[];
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
 * This is the base type used in registries and services. It uses `unknown` for
 * the report type to allow storing any form without variance issues.
 *
 * For type-safe form definitions, use the `defineForm()` helper function.
 *
 * @template TSchema - The Zod object schema type
 */
export type Form<
  TSchema extends z.ZodObject<z.ZodRawShape> = z.ZodObject<z.ZodRawShape>,
> = {
  /** Unique form identifier (used in API routes) */
  id: string;
  /** Localized URL slugs keyed by locale */
  slugs: Partial<Record<SupportedLocale, string>>;
  /** i18n key for the form name */
  nameKey: string;
  /** i18n key for the form description */
  descriptionKey?: string;
  /** Zod schema defining the form fields */
  schema: TSchema;
  /** AI assistant configuration (for chat interactions) */
  aiConfiguration: AIConfiguration;
  /**
   * Analysis configuration for generating structured reports.
   *
   * Note: The ReportComponent accepts `unknown` at this level for registry
   * compatibility. Use `defineForm()` for type-safe component validation.
   */
  analysisConfiguration: AnalysisConfigurationBase;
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
  /**
   * AI configuration for standalone chat (e.g. landing page, no form context).
   * When present, used instead of aiConfiguration when mode is "standalone".
   * Falls back to aiConfiguration if not set.
   */
  standaloneAiConfiguration?: AIConfiguration;
  /**
   * Suggested prompts for standalone chat, keyed by locale.
   */
  standaloneSuggestions?: Partial<Record<SupportedLocale, string[]>>;
};

/**
 * Type-safe form definition input for the `defineForm()` helper.
 *
 * This type has the full generic parameter for TReport, allowing TypeScript
 * to validate that `ReportComponent` matches `reportSchema`.
 *
 * @template TSchema - The Zod object schema type
 * @template TReport - The analysis report type (inferred from reportSchema)
 */
export type FormDefinition<
  TSchema extends z.ZodObject<z.ZodRawShape>,
  TReport,
> = {
  id: string;
  slugs: Partial<Record<SupportedLocale, string>>;
  nameKey: string;
  descriptionKey?: string;
  schema: TSchema;
  aiConfiguration: AIConfiguration;
  /** Type-safe analysis configuration with validated ReportComponent */
  analysisConfiguration: AnalysisConfiguration<TReport>;
  messages: Partial<Record<SupportedLocale, MessageLoader>>;
  suggestions?: Partial<Record<SupportedLocale, string[]>>;
  /**
   * AI configuration for standalone chat (e.g. landing page, no form context).
   * When present, used instead of aiConfiguration when mode is "standalone".
   * Falls back to aiConfiguration if not set.
   */
  standaloneAiConfiguration?: AIConfiguration;
  /**
   * Suggested prompts for standalone chat, keyed by locale.
   */
  standaloneSuggestions?: Partial<Record<SupportedLocale, string[]>>;
};

/**
 * Define a form with full type safety that is registry-compatible.
 *
 * This helper validates at compile time that:
 * - `ReportComponent` accepts props matching `z.infer<typeof reportSchema>`
 * - All required fields are present
 *
 * The returned form is compatible with registries and services that use the
 * base `Form` type.
 *
 * @example
 * ```typescript
 * export const myForm = defineForm({
 *   id: "my-form",
 *   schema: mySchema,
 *   analysisConfiguration: {
 *     reportSchema: myReportSchema,
 *     ReportComponent: MyReportComponent, // TypeScript validates this!
 *     systemPrompt: "...",
 *   },
 *   // ...
 * });
 * ```
 */
export function defineForm<TSchema extends z.ZodObject<z.ZodRawShape>, TReport>(
  definition: FormDefinition<TSchema, TReport>,
): Form<TSchema> {
  // The cast is safe: at runtime the types are compatible.
  // TypeScript's variance rules prevent direct assignment, but the structure
  // is identical - we're just "erasing" the TReport generic for registry use.
  return definition as unknown as Form<TSchema>;
}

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
  F extends Form<infer T> ? z.infer<T> : never;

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
