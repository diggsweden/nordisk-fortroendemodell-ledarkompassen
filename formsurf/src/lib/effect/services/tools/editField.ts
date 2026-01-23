/**
 * Edit field tool definition.
 *
 * Allows the AI to suggest values for form fields with reasoning.
 */

import { z } from 'zod';
import { tool } from 'ai';

/**
 * Input schema for edit field suggestions.
 */
const editFieldSchema = z.object({
  fieldName: z.string().describe('Name of the field to edit'),
  suggestedValue: z
    .union([z.string(), z.number(), z.boolean(), z.array(z.string())])
    .describe('The suggested value for the field'),
  reasoning: z.string().describe('Why this value is suggested'),
});

/**
 * Tool for suggesting edits to form fields.
 *
 * The AI uses this to recommend values based on context and user input.
 * Returns a structured response for client-side execution.
 */
export const editFieldTool = tool({
  description: 'Suggest a value for a form field with reasoning',
  inputSchema: editFieldSchema,
  execute: (input) => ({
    action: 'editSuggestion' as const,
    fieldName: input.fieldName,
    suggestedValue: input.suggestedValue,
    reasoning: input.reasoning,
  }),
});
