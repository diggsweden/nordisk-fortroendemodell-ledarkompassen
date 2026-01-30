/**
 * Form service for loading and accessing form definitions.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 */

import type { SystemModelMessage } from "ai";
import { Effect } from "effect";

import { getFormById } from "@/forms";
import type { AIToolConfiguration, Form } from "@/forms/types";
import { getKnowledgeCollection } from "@/forms/types";
import { mergeWithGlobalPrompt } from "@/lib/ai/system-prompt";
import { type FieldMeta, getSchemaFieldMeta } from "@/lib/schemas/types";
import { NotFoundError } from "../errors";
import { ToolRegistry, ToolRegistryLayer } from "./ToolRegistry";
import type { FieldStateRecord, PromptContext } from "./types";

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
  dependencies: [ToolRegistryLayer],
  effect: Effect.gen(function* () {
    const registry = yield* ToolRegistry;

    const availableTools = Object.keys(registry.tools);

    /**
     * Build schema context from field metadata.
     */
    function buildSchemaContext(fieldMeta: Map<string, FieldMeta>): string {
      if (fieldMeta.size === 0) {
        return "No fields defined.";
      }

      const lines: string[] = [];

      for (const [fieldName, meta] of fieldMeta) {
        const parts = [`- ${fieldName}`];
        parts.push(`  Type: ${meta.inputType}`);

        if (meta.aiHint) {
          parts.push(`  AI Hint: ${meta.aiHint}`);
        }

        if (meta.dependencies && meta.dependencies.length > 0) {
          parts.push(`  Depends on: ${meta.dependencies.join(", ")}`);
        }

        // Handle options for select/radio types
        if ("options" in meta) {
          const optionValues = meta.options.map((o) => o.value).join(", ");
          parts.push(`  Options: ${optionValues}`);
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
     * Build tools context from configuration.
     * Derives available tools dynamically from allTools registry.
     * Includes knowledge collection info for searchKnowledge tool.
     */
    function buildToolsContext(
      toolConfigs?: AIToolConfiguration[],
      knowledgeCollection?: string,
    ): string {
      const allToolNames = Object.keys(availableTools).join(", ");
      const parts: string[] = [];

      if (!toolConfigs || toolConfigs.length === 0) {
        parts.push(`All tools available: ${allToolNames}`);
      } else {
        const enabledTools = toolConfigs
          .filter((t) => t.enabled)
          .map((t) => t.name);
        const disabledTools = toolConfigs
          .filter((t) => !t.enabled)
          .map((t) => t.name);

        if (enabledTools.length > 0) {
          parts.push(`Enabled: ${enabledTools.join(", ")}`);
        }

        if (disabledTools.length > 0) {
          parts.push(`Disabled: ${disabledTools.join(", ")}`);
        }
      }

      // Add knowledge collection instructions if configured
      if (knowledgeCollection) {
        parts.push("");
        parts.push("### Knowledge Base");
        parts.push(`Collection: "${knowledgeCollection}"`);
        parts.push(
          "Use the searchKnowledge tool to find relevant information from this knowledge base. " +
            "When searching, always pass the collection name exactly as shown above.",
        );
      }

      return parts.join("\n");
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

    return {
      /**
       * Get a form by its ID.
       *
       * @param formId - The unique form identifier
       * @returns Effect that yields the form or fails with NotFoundError
       */
      getById: (formId: string): Effect.Effect<Form, NotFoundError> =>
        Effect.gen(function* () {
          const form = getFormById(formId);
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
       * Build the system prompt with full form context.
       *
       * Assembles context from:
       * - Form's base system prompt messages
       * - Form information (ID, step, locale)
       * - Current field values and errors
       * - Field metadata from registry
       * - Available tools configuration
       * - Default instructions
       *
       * @param context - The prompt building context
       * @returns Effect yielding an array of SystemModelMessage
       */
      buildPromptContext: (
        context: PromptContext,
      ): Effect.Effect<SystemModelMessage[]> =>
        Effect.gen(function* () {
          const { form, fieldState, currentStep, locale } = context;
          // Merge global security rules with form-specific prompt
          const basePromptMessages: SystemModelMessage[] =
            mergeWithGlobalPrompt(form.aiConfiguration.systemPrompt);

          // Get field metadata from registry
          const fieldMeta = getSchemaFieldMeta(form.schema);

          // Build context sections
          const schemaContext = buildSchemaContext(fieldMeta);
          const fieldContext = buildFieldContext(fieldState);
          // Derive knowledge collection from form ID (single source of truth)
          const knowledgeCollection = getKnowledgeCollection(form.id);
          const toolsContext = buildToolsContext(
            form.aiConfiguration.tools,
            knowledgeCollection,
          );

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

            // Available Tools
            {
              role: "system",
              content: `## Available Tools\n${toolsContext}`,
            },

            // Default Instructions
            {
              role: "system",
              content: `## Instructions
  - When suggesting field values, always provide reasoning
  - Use the highlightField tool to draw attention to fields that need user attention
  - Respond in the user's language when possible
  - Be concise but helpful
  - If a field has an error, acknowledge it and offer guidance`,
            },
          ];

          return yield* Effect.succeed(systemMessages);
        }),
    };
  }),
}) {}
