/**
 * Form service for loading and accessing form definitions.
 */
import "server-only";

import type { SystemModelMessage } from "ai";
import { Context, Effect, Layer } from "effect";

import { getFormById } from "@/forms";
import type { Form } from "@/forms/types";
import { createFormTranslator } from "@/i18n/translator";
import { buildPlainLanguagePrompt } from "@/lib/ai/plain-language";
import { mergeWithGlobalPrompt } from "@/lib/ai/system-prompt";
import {
  prepareFieldConfigs,
  type ResolvedFieldConfig,
} from "@/lib/form-utils";
import {
  buildFieldPageMap,
  buildWizardPages,
  type WizardPage,
} from "@/lib/form-wizard";
import { type FieldMeta, getSchemaFieldMeta } from "@/lib/schemas/types";
import { NotFoundError, ValidationError } from "../errors";
import {
  type AnalysisSubmission,
  formatSubmission,
} from "./analysis-submission";
import {
  type FieldStateRecord,
  type PromptContext,
  ValidatedSystemPrompt,
} from "./types";

// =============================================================================
// Form Service
// =============================================================================

/**
 * Service for loading and accessing form definitions.
 *
 * Provides typed access to form schemas, field metadata, and prompt building.
 */
export class FormService extends Context.Service<FormService>()("FormService", {
  make: Effect.gen(function* () {
    /**
     * Build schema context from resolved field configs.
     * Uses translated labels and option labels for AI context.
     */
    function buildSchemaContext(
      fieldConfigs: ResolvedFieldConfig[],
      fieldPageMap?: Map<string, WizardPage>,
    ): string {
      if (fieldConfigs.length === 0) {
        return "No fields defined.";
      }

      const lines: string[] = [];

      for (const config of fieldConfigs) {
        // Include both field id and translated label
        const parts = [`- ${config.label}`];
        parts.push(`  ID: ${config.id}`);
        parts.push(`  Type: ${config.inputType}`);

        const page = fieldPageMap?.get(config.id);
        if (page) {
          parts.push(`  Page: ${page.page} (${page.title})`);
        }

        if (config.required) {
          parts.push(`  Required: yes`);
        }

        if (config.description) {
          parts.push(`  Description: ${config.description}`);
        }

        if (config.aiHint) {
          parts.push(`  AI Hint: ${config.aiHint}`);
        }

        if (config.dependencies && config.dependencies.length > 0) {
          parts.push(`  Depends on: ${config.dependencies.join(", ")}`);
        }

        // Handle options for select/radio/checkbox-group types
        if ("options" in config) {
          const optionLabels = config.options
            .map((o) => `${o.value}: ${o.label}`)
            .join(", ");
          parts.push(`  Options: ${optionLabels}`);
        }

        lines.push(parts.join("\n"));
      }

      return lines.join("\n");
    }

    /**
     * Build field context from current state.
     */
    function buildFieldContext(fieldState: FieldStateRecord): string {
      const entries = Object.entries(fieldState);

      if (entries.length === 0) {
        return "No fields have been filled yet.";
      }

      return entries
        .map(([fieldName, state]) => {
          const parts = [`- ${fieldName}: ${formatValue(state.value)}`];

          if (state.fieldError) {
            parts.push(`  [ERROR: ${state.fieldError}]`);
          }

          if (state.isHighlighted) {
            parts.push(`  [HIGHLIGHTED]`);
          }

          // Include pending and rejected suggestions, useful context.
          if (state.editSuggestion?.status === "pending") {
            parts.push(
              `  [PENDING SUGGESTION: ${state.editSuggestion.suggestedValue.toString()}]`,
            );
          } else if (state.editSuggestion?.status === "rejected") {
            parts.push(
              `  [REJECTED SUGGESTION: ${state.editSuggestion.suggestedValue.toString()}]`,
            );
          }

          return parts.join("\n");
        })
        .join("\n");
    }

    /** Human label for a page: "Step 2 — Communicate clearly". */
    function pageLabel(page: WizardPage): string {
      return page.numberedIndex !== null
        ? `Step ${page.numberedIndex} — ${page.title}`
        : page.title;
    }

    /**
     * Build the STATIC multi-page context block: the page list plus
     * cross-page behavior rules for the assistant.
     *
     * Deliberately step-free. Both configured providers (mistral, openai)
     * cache on the longest stable request prefix, so anything volatile here
     * would invalidate the large "Available Fields" block that follows it
     * on every step change. The active step gets its own block at the
     * prompt tail — see buildActivePageContext.
     */
    function buildPagesContext(pages: WizardPage[]): string {
      const lines = pages.map((p) => {
        const line = `- Page ${p.page}: ${pageLabel(p)}`;
        // The description is what actually defines the principle — users read
        // it behind the section info button, so the model should have it too.
        return p.description ? `${line}\n    Covers: ${p.description}` : line;
      });

      return [
        `This is a multi-step form with ${pages.length} pages:`,
        ...lines,
        "",
        "### Multi-Page Rules",
        "- You may suggest edits (editFields) for fields on ANY page.",
        "- When any edit targets a field on a page BEFORE the current page, you MUST explicitly tell the user which page it is on and what you suggested — they have already passed that page and will not see it otherwise.",
        "- Prefer fields on the current page unless the user asks otherwise.",
        "- Use navigateForm to move between pages when the user asks to go somewhere or wants to review a suggestion on another page. Offer navigation; do not navigate unasked.",
        "- Moving forward validates ONLY the current page; intermediate pages may be left blank and revisited later.",
        "- When the user asks to navigate, ALWAYS call navigateForm — never predict failure from earlier attempts or conversation history. Field state changes between turns; the tool's result is the only source of truth for whether navigation succeeds.",
        "- The user sees an assistant heading naming the active step. Frame guidance around that step, but answer questions about ANY part of the form when asked.",
      ].join("\n");
    }

    /**
     * Build the VOLATILE active-page block. Kept at the prompt tail next to
     * the field state so a step change invalidates only a few tokens of
     * cached prefix.
     */
    function buildActivePageContext(
      pages: WizardPage[],
      currentStep: number | undefined,
    ): string {
      // Treat non-integer or out-of-range steps as unknown — the client may
      // not have sent a step yet, or sent a stale/invalid one.
      const validStep =
        currentStep !== undefined &&
        Number.isInteger(currentStep) &&
        currentStep >= 1 &&
        currentStep <= pages.length
          ? currentStep
          : undefined;

      if (validStep === undefined) {
        return "Current Page: unknown (assume page 1)";
      }

      // Safe to index by validStep - 1: buildWizardPages assigns
      // `page: idx + 1`, so page numbers are always contiguous 1..N in
      // array order.
      return `Current Page: ${validStep} (${pageLabel(pages[validStep - 1])})`;
    }

    /**
     * Format a field value for display in the prompt.
     */
    function formatValue(value: unknown): string {
      if (value === undefined || value === null || value === "") {
        return "(empty)";
      }

      if (Array.isArray(value)) {
        return value.length > 0 ? `[${value.join(", ")}]` : "(empty array)";
      }

      if (typeof value === "boolean") {
        return value ? "Yes" : "No";
      }

      if (typeof value === "number") {
        return String(value);
      }

      if (typeof value === "string") {
        return value;
      }

      if (typeof value === "object") {
        return JSON.stringify(value);
      }

      // Handle remaining types (symbol, bigint, function, etc.)
      if (typeof value === "bigint") {
        return String(value);
      }

      // For any other types, use JSON.stringify to avoid [object Object]
      try {
        return JSON.stringify(value);
      } catch {
        return "(unserializable value)";
      }
    }

    /**
     * Format form data with translated field labels for analysis.
     */
    /**
     * Build the structured analysis submission: every question with the
     * option label the respondent chose (and its scale position), blanks
     * marked, grouped by the form's sections. See analysis-submission.ts.
     */
    const buildAnalysisSubmission = (
      form: Form,
      data: Record<string, unknown>,
      locale: string,
    ): Effect.Effect<AnalysisSubmission, ValidationError> =>
      Effect.gen(function* () {
        if (!form.analysisConfiguration) {
          return yield* new ValidationError({
            field: "form",
            message: "Form does not support analysis",
          });
        }

        const fieldConfigs = yield* Effect.promise(() =>
          prepareFieldConfigs(form.id, locale),
        );

        return formatSubmission({
          fieldConfigs,
          data,
          sections: form.sections,
          locale,
          policy: form.analysisConfiguration.submissionPolicy,
        });
      });

    return {
      /**
       * Get a form by its ID.
       *
       * @param formId - The unique form identifier
       * @returns Effect that yields the form or fails with NotFoundError
       */
      getById: (
        formId: string,
        locale: string,
      ): Effect.Effect<Form, NotFoundError> =>
        Effect.gen(function* () {
          const form = getFormById(formId, locale);
          if (!form) {
            return yield* new NotFoundError({ resource: "Form", id: formId });
          }
          return form;
        }),

      /**
       * Extract field metadata from a form using the schema registry.
       *
       * Uses the existing formRegistry pattern instead of hacky _zod.meta access.
       *
       * @param form - The form definition
       * @returns Map of field names to their metadata
       */
      getFieldMeta: (form: Form): Map<string, FieldMeta> =>
        getSchemaFieldMeta(form.schema),

      /**
       * Get resolved field configs with translated labels for a form.
       *
       * Resolves all translation keys (labels, descriptions, options) to
       * actual strings using the form's messages for the given locale.
       *
       * @param formId - The form identifier
       * @param locale - The locale to use for translations
       * @returns Effect yielding resolved field configurations
       */
      getResolvedFieldConfigs: (
        formId: string,
        locale: string,
      ): Effect.Effect<ResolvedFieldConfig[]> =>
        Effect.promise(() => prepareFieldConfigs(formId, locale)),

      /**
       * Build the system prompt with full form context.
       *
       * Assembles context from:
       * - Form's base system prompt messages
       * - Form information (ID, step, locale)
       * - Current field values and errors
       * - Field metadata from schema (with resolved translations)
       * - Default instructions
       *
       * Note: Tool descriptions are passed to the LLM automatically by the AI SDK.
       *
       * @param context - The prompt building context
       * @returns Effect yielding an array of SystemModelMessage
       */
      buildPromptContext: (
        context: PromptContext,
      ): Effect.Effect<ValidatedSystemPrompt> =>
        Effect.gen(function* () {
          const { form, fieldState, currentStep, locale } = context;
          // Merge global security rules with form-specific prompt
          const basePromptMessages: SystemModelMessage[] =
            mergeWithGlobalPrompt(form.aiConfiguration.systemPrompt);

          // Get resolved field configs with translated labels (cached)
          // Falls back to locale 'en' if not provided
          const resolvedLocale = locale ?? "en";
          const fieldConfigs = yield* Effect.promise(() =>
            prepareFieldConfigs(form.id, resolvedLocale),
          );

          // Derive wizard pages from the already-resolved field configs —
          // avoids the duplicate schema walk prepareWizardPages would do.
          const wizardPages = form.sections?.length
            ? buildWizardPages({
                fields: fieldConfigs.map((c) => ({
                  id: c.id,
                  sectionKey: c.sectionKey,
                })),
                sections: form.sections,
                pages: form.pages,
                t: yield* Effect.promise(() =>
                  createFormTranslator(resolvedLocale, form.id),
                ),
              })
            : null;
          const fieldPageMap = wizardPages
            ? buildFieldPageMap(wizardPages)
            : undefined;

          // Build context sections
          const schemaContext = buildSchemaContext(fieldConfigs, fieldPageMap);
          const fieldContext = buildFieldContext(fieldState);

          // Build form info content. Wizard forms carry the step exclusively
          // as "Current Page" in the Form Pages block — avoid a dual label.
          const formInfoParts = [`Form ID: ${form.id}`];
          // Only reachable for forms without wizard pages — chat-provider.tsx
          // sends currentStep exclusively when a wizard exists. Keep it that
          // way: Form Information sits ahead of the static Available Fields
          // block, so volatile content here would break prefix caching.
          if (!wizardPages && currentStep !== undefined) {
            formInfoParts.push(`Current Step: ${String(currentStep)}`);
          }
          if (locale) {
            formInfoParts.push(`User Locale: ${locale}`);
          }

          // Plain language for the user's locale, shaped by the form's
          // writing policy. Depends only on locale and form, so it sits in
          // the static prefix with the base prompt.
          const plainLanguage = buildPlainLanguagePrompt({
            locale: resolvedLocale,
            channel: "chat",
            policy: form.writing,
          });

          // Assemble system messages array
          const systemMessages: SystemModelMessage[] = [
            // Include all base prompt messages from form configuration
            ...basePromptMessages,

            ...(plainLanguage
              ? [{ role: "system" as const, content: plainLanguage }]
              : []),

            // Form Information
            {
              role: "system",
              content: `## Form Information\n${formInfoParts.join("\n")}`,
            },

            // Form Pages (multi-page forms only) — static, stays cacheable
            ...(wizardPages
              ? [
                  {
                    role: "system" as const,
                    content: `## Form Pages\n${buildPagesContext(wizardPages)}`,
                  },
                ]
              : []),

            // Available Fields
            {
              role: "system",
              content: `## Available Fields\n${schemaContext}`,
            },

            // Active Page (multi-page forms only) — volatile. Must stay AFTER
            // every static block: providers cache on the longest stable
            // prefix, so a step change here invalidates only the tail.
            ...(wizardPages
              ? [
                  {
                    role: "system" as const,
                    content: `## Active Page\n${buildActivePageContext(wizardPages, currentStep)}`,
                  },
                ]
              : []),

            // Current Field State
            {
              role: "system",
              content: `## Current Field State\n${fieldContext}`,
            },
          ];

          return new ValidatedSystemPrompt({ systemPrompt: systemMessages });
        }),

      /**
       * Build the structured analysis submission (see above). Pipelines that
       * assess one section at a time read `sections`; `prompt` is the whole
       * submission as one string.
       *
       * @param form - The form definition (must have analysisConfiguration)
       * @param data - Validated form data
       * @param locale - Locale for field and option label translations
       */
      buildAnalysisSubmission,

      /**
       * Build the analysis prompt with formatted form data — the flat form of
       * `buildAnalysisSubmission` for callers that need only the string.
       */
      buildAnalysisPrompt: (
        form: Form,
        data: Record<string, unknown>,
        locale: string,
      ): Effect.Effect<string, ValidationError> =>
        buildAnalysisSubmission(form, data, locale).pipe(
          Effect.map((submission) => submission.prompt),
        ),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
