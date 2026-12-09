/**
 * Form-level type definitions.
 *
 * These types define the structure for complete form definitions
 * including AI configuration and tool settings.
 */

import type { DocumentProps } from "@react-pdf/renderer";
import type { SystemModelMessage } from "ai";
import type React from "react";
import type { z } from "zod";
import type { SupportedLocale } from "@/i18n/routing";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import type { FormId } from "./form-ids";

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
 * A form section — a titled group of fields.
 *
 * `key` must match the `sectionKey` registered on the section's fields
 * (it is itself a translation key, e.g. "sections.prompt-1").
 */
export type FormSectionDef = {
  /** Section key — matches field meta `sectionKey`; also the title translation key */
  key: string;
  /** Info tooltip translation key (rendered next to the section title) */
  descriptionKey?: string;
  /**
   * Whether this section participates in "Principle X of Y" numbering.
   * @default true
   */
  numbered?: boolean;
};

/**
 * Props contract for form-owned PDF report templates.
 *
 * @template TReport - The type of the analysis report
 */
export type ReportPDFProps<TReport> = {
  report: TReport;
  sources: SourceDocument[];
  createdAt: string;
  /**
   * Translations function scoped to the "report" namespace. Values fill the
   * placeholders of an ICU message.
   */
  t: (key: string, values?: Record<string, string | number>) => string;
};

/**
 * Base analysis configuration used in the registry-compatible Form type.
 *
 * The analyze function is an Effect program that takes form data and returns
 * a structured report. Forms own their pipeline — the framework only defines
 * the input/output contract.
 */
export type AnalysisConfigurationBase = {
  /**
   * Zod schema for the report `analyze` produces. Used to validate stored
   * or fixture reports before they reach a renderer.
   */
  reportSchema: z.ZodType;
  /**
   * What this form adds to the shared submission format: its own instructions
   * in the prompt, and the sentence its report may quote per answer. Omit it
   * and the submission carries the answers and the notation, nothing else.
   * Never put one form's writing rules in the shared formatter.
   */
  submissionPolicy?: import("@/lib/effect/services/analysis-submission").SubmissionPolicy;
  /**
   * The form's analysis pipeline as an Effect program.
   */
  analyze: (
    input: import("@/lib/effect/services/analysis-types").AnalysisInput,
  ) => import("effect").Effect.Effect<
    import("@/lib/effect/services/analysis-types").AnalysisResult<unknown>,
    import("@/lib/effect/services/analysis-types").AnalysisError,
    | import("@/lib/effect/services/RetrievalService").RetrievalService
    | import("@/lib/effect/services/GenerationService").GenerationService
    | import("@/lib/effect/services/CitationService").CitationService
    | import("@/lib/effect/services/AIProvider").AIProvider
  >;
};

/**
 * Type-safe analysis configuration for use with `defineForm()`.
 *
 * @template TReport - The type of the analysis report
 */
export type AnalysisConfiguration<TReport> = {
  /** Zod schema for the report `analyze` produces. */
  reportSchema: z.ZodType<TReport>;
  /**
   * What this form adds to the shared submission format: its own instructions
   * in the prompt, and the sentence its report may quote per answer. Omit it
   * and the submission carries the answers and the notation, nothing else.
   * Never put one form's writing rules in the shared formatter.
   */
  submissionPolicy?: import("@/lib/effect/services/analysis-submission").SubmissionPolicy;
  analyze: (
    input: import("@/lib/effect/services/analysis-types").AnalysisInput,
  ) => import("effect").Effect.Effect<
    import("@/lib/effect/services/analysis-types").AnalysisResult<TReport>,
    import("@/lib/effect/services/analysis-types").AnalysisError,
    | import("@/lib/effect/services/RetrievalService").RetrievalService
    | import("@/lib/effect/services/GenerationService").GenerationService
    | import("@/lib/effect/services/CitationService").CitationService
    | import("@/lib/effect/services/AIProvider").AIProvider
  >;
};

/**
 * Render-side renderers for a form's analysis report.
 *
 * Deliberately NOT part of `Form`: these are JSX modules, and the form
 * registry is imported by CLI scripts and server services that run under
 * node's native type stripping, which cannot transform JSX. Renderers are
 * resolved by form ID from `report-renderers.ts` at the render site instead.
 *
 * @template TReport - The type of the analysis report
 */
export type ReportRenderers<TReport> = {
  /** React component for rendering the analysis report. */
  ReportComponent: React.ComponentType<{
    report: TReport;
    locale: string;
    sources: SourceDocument[];
    createdAt: string;
  }>;
  /**
   * PDF template for the analysis report (@react-pdf/renderer document).
   * Called as a plain function (not JSX) by the PDF route handlers.
   * Validated against the same TReport as ReportComponent.
   */
  ReportPDF: (
    props: ReportPDFProps<TReport>,
  ) => React.ReactElement<DocumentProps>;
};

/**
 * Registry-compatible renderers, with the report type erased.
 */
export type ReportRenderersBase = {
  ReportComponent: React.ComponentType<{
    // biome-ignore lint/suspicious/noExplicitAny: Required for variance - component receives typed report at runtime
    report: any;
    locale?: string;
    sources: SourceDocument[];
    createdAt: string;
  }>;
  // biome-ignore lint/suspicious/noExplicitAny: Required for variance - template receives typed report at runtime
  ReportPDF: (props: ReportPDFProps<any>) => React.ReactElement<DocumentProps>;
};

/**
 * Define a form's report renderers with full type safety.
 *
 * Validates at compile time that both `ReportComponent` and `ReportPDF`
 * accept props matching the form's report type, then erases `TReport` so the
 * pair is storable in the renderer registry.
 *
 * @example
 * ```typescript
 * import type { AnalysisReport } from "./report-schema";
 *
 * export const myFormRenderers = defineReportRenderers<AnalysisReport>({
 *   ReportComponent: MyReport,
 *   ReportPDF: MyReportPDF,
 * });
 * ```
 */
export function defineReportRenderers<TReport>(
  renderers: ReportRenderers<TReport>,
): ReportRenderersBase {
  // The cast is safe: at runtime the types are compatible. TypeScript's
  // variance rules prevent direct assignment - we're only erasing TReport.
  return renderers as unknown as ReportRenderersBase;
}

/**
 * Messages object type for form-specific translations.
 *
 * `Record<string, any>` is required here because `next-intl`'s `createTranslator`
 * infers literal translation keys (e.g. `"common.submit"`) from the specific
 * shape of the messages object passed in. A stricter type (e.g. recursive
 * `string | Messages`) collapses the inferred key set to `never` and breaks
 * every `t("...")` call site. This is a third-party library boundary.
 */
// biome-ignore lint/suspicious/noExplicitAny: next-intl key inference requires the loose type — see doc above.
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
  /** Unique form identifier (used in API routes and the internal route path) */
  id: FormId;
  /** i18n key for the form name */
  nameKey: string;
  /** i18n key for the form description */
  descriptionKey?: string;
  /** Zod schema defining the form fields */
  schema: TSchema;
  /** AI assistant configuration (for chat interactions) */
  aiConfiguration: AIConfiguration;
  /**
   * What the form's model-written text — chat answers and report — may do.
   * Read by the plain-language prompt block; defaults to
   * `DEFAULT_WRITING_POLICY` (instructions allowed).
   */
  writing?: import("@/lib/ai/plain-language").WritingPolicy;
  /**
   * Analysis configuration for generating structured reports.
   *
   * Note: The ReportComponent accepts `unknown` at this level for registry
   * compatibility. Use `defineForm()` for type-safe component validation.
   */
  analysisConfiguration?: AnalysisConfigurationBase;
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
   * The service's landing page (on dataportal.se), keyed by locale.
   * Resolve through `getFormLandingPage`, which falls back to English.
   */
  landingPages?: Partial<Record<SupportedLocale, string>>;
  /**
   * Ordered section definitions. When present, the form renders as a
   * multi-page wizard. Every field in the schema must then declare a
   * `sectionKey` matching one of these keys.
   */
  sections?: FormSectionDef[];
  /**
   * Groups section keys into wizard pages. Each inner array is one page.
   * Every section key must appear exactly once. Page order follows this
   * array, not the `sections` array.
   * @default one page per section
   */
  pages?: string[][];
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
  id: FormId;
  nameKey: string;
  descriptionKey?: string;
  schema: TSchema;
  aiConfiguration: AIConfiguration;
  /**
   * What the form's model-written text — chat answers and report — may do.
   * Read by the plain-language prompt block; defaults to
   * `DEFAULT_WRITING_POLICY` (instructions allowed).
   */
  writing?: import("@/lib/ai/plain-language").WritingPolicy;
  /** Type-safe analysis configuration with validated ReportComponent */
  analysisConfiguration?: AnalysisConfiguration<TReport>;
  messages: Partial<Record<SupportedLocale, MessageLoader>>;
  suggestions?: Partial<Record<SupportedLocale, string[]>>;
  landingPages?: Partial<Record<SupportedLocale, string>>;
  /**
   * Ordered section definitions. When present, the form renders as a
   * multi-page wizard. Every field in the schema must then declare a
   * `sectionKey` matching one of these keys.
   */
  sections?: FormSectionDef[];
  /**
   * Groups section keys into wizard pages. Each inner array is one page.
   * Every section key must appear exactly once. Page order follows this
   * array, not the `sections` array.
   * @default one page per section
   */
  pages?: string[][];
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
 * The form's landing page for a locale, falling back to English.
 * Undefined when neither is configured.
 */
export function getFormLandingPage(
  form: Pick<Form, "landingPages">,
  locale: string,
): string | undefined {
  return (
    form.landingPages?.[locale as SupportedLocale] ?? form.landingPages?.en
  );
}

/**
 * Collection name suffix for RAG knowledge collections.
 * Must match the COLLECTION_SUFFIX in chroma/ingest.py
 */
const COLLECTION_SUFFIX = "-docs";

/**
 * Optional prefix for RAG collection names, from CHROMA_COLLECTION_PREFIX.
 *
 * Lets a test stack share a running ChromaDB with dev while namespacing its
 * collections (e.g. "test-") so test-side ingestion can't clobber the dev
 * collections. Empty by default — dev/prod use the bare `{formId}-docs` name.
 * Read lazily so it always reflects the current server env (and resolves to
 * "" in the browser bundle, where non-public env vars are undefined).
 */
function getCollectionPrefix(): string {
  return process.env.CHROMA_COLLECTION_PREFIX ?? "";
}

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
  return `${getCollectionPrefix()}${formId}${COLLECTION_SUFFIX}`;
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
