/**
 * Form service for loading and accessing form definitions.
 */
import "server-only";

import type { SystemModelMessage } from "ai";
import { Effect } from "effect";

import { getFormById } from "@/forms";
import type { Form } from "@/forms/types";
import { mergeWithGlobalPrompt } from "@/lib/ai/system-prompt";
import {
  prepareFieldConfigs,
  type ResolvedFieldConfig,
} from "@/lib/form-utils";
import { type FieldMeta, getSchemaFieldMeta } from "@/lib/schemas/types";
import { NotFoundError, ValidationError } from "../errors";
import {
  type FieldStateRecord,
  type PromptContext,
  type StandalonePromptContext,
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
export class FormService extends Effect.Service<FormService>()("FormService", {
  accessors: true,
  effect: Effect.gen(function* () {
    /**
     * Build schema context from resolved field configs.
     * Uses translated labels and option labels for AI context.
     */
    function buildSchemaContext(fieldConfigs: ResolvedFieldConfig[]): string {
      if (fieldConfigs.length === 0) {
        return "No fields defined.";
      }

      const lines: string[] = [];

      for (const config of fieldConfigs) {
        // Include both field id and translated label
        const parts = [`- ${config.label}`];
        parts.push(`  ID: ${config.id}`);
        parts.push(`  Type: ${config.inputType}`);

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

          if (state.editSuggestion) {
            parts.push(
              `  [PENDING SUGGESTION: ${state.editSuggestion.suggestedValue.toString()}]`,
            );
          }

          return parts.join("\n");
        })
        .join("\n");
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
    function formatDataWithLabels(
      data: Record<string, unknown>,
      fieldConfigs: ResolvedFieldConfig[],
    ): string {
      const configMap = new Map(fieldConfigs.map((c) => [c.id, c]));

      return Object.entries(data)
        .map(([name, value]) => {
          const config = configMap.get(name);
          const label = config?.label ?? name;
          const formattedValue = formatValue(value);

          const parts = [`**${label}**: ${formattedValue}`];
          if (config?.description) {
            parts.push(`  _${config.description}_`);
          }
          return parts.join("\n");
        })
        .join("\n\n");
    }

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
       * Results are cached via prepareFieldConfigs' "use cache" directive.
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

          // Build context sections
          const schemaContext = buildSchemaContext(fieldConfigs);
          const fieldContext = buildFieldContext(fieldState);

          // Build form info content
          const formInfoParts = [`Form ID: ${form.id}`];
          if (currentStep !== undefined) {
            formInfoParts.push(`Current Step: ${String(currentStep)}`);
          }
          if (locale) {
            formInfoParts.push(`User Locale: ${locale}`);
          }

          // Assemble system messages array
          const systemMessages: SystemModelMessage[] = [
            // Include all base prompt messages from form configuration
            ...basePromptMessages,

            // Form Information
            {
              role: "system",
              content: `## Form Information\n${formInfoParts.join("\n")}`,
            },

            // Available Fields
            {
              role: "system",
              content: `## Available Fields\n${schemaContext}`,
            },

            // Current Field State
            {
              role: "system",
              content: `## Current Field State\n${fieldContext}`,
            },
          ];

          return new ValidatedSystemPrompt({ systemPrompt: systemMessages });
        }),

      /**
       * Build system prompt for standalone chat mode (no form fields).
       *
       * Uses standaloneAiConfiguration if present, falls back to aiConfiguration.
       * Skips field schema and field state context — only includes base prompt
       * and locale information.
       */
      buildStandalonePromptContext: (
        context: StandalonePromptContext,
      ): Effect.Effect<ValidatedSystemPrompt> =>
        Effect.sync(() => {
          const { form, locale } = context;
          const aiConfig =
            form.standaloneAiConfiguration ?? form.aiConfiguration;
          const basePromptMessages: SystemModelMessage[] =
            mergeWithGlobalPrompt(aiConfig.systemPrompt, "standalone");

          const systemMessages: SystemModelMessage[] = [
            ...basePromptMessages,
            {
              role: "system",
              content: `## Session Information\nLocale: ${locale}`,
            },
          ];

          return new ValidatedSystemPrompt({ systemPrompt: systemMessages });
        }),

      /**
       * Build the analysis prompt with formatted form data.
       *
       * Formats the submitted data with translated field labels so the AI
       * understands what each field represents.
       *
       * @param form - The form definition (must have analysisConfiguration)
       * @param data - Validated form data
       * @param locale - Locale for field label translations
       * @returns Effect yielding the formatted prompt string
       */
      buildAnalysisPrompt: (
        form: Form,
        data: Record<string, unknown>,
        locale: string,
      ): Effect.Effect<string, ValidationError> =>
        Effect.gen(function* () {
          const config = form.analysisConfiguration;
          if (!config) {
            return yield* new ValidationError({
              field: "form",
              message: "Form does not support analysis",
            });
          }

          // Get resolved field configs with translated labels
          const fieldConfigs = yield* Effect.promise(() =>
            prepareFieldConfigs(form.id, locale),
          );

          // Format data with field labels
          const formattedData = formatDataWithLabels(data, fieldConfigs);

          // Combine system prompt with formatted data
          return `${config.systemPrompt}\n\n## Form Submission Data\n\n${formattedData}`;
        }),
    };
  }),
}) {}
