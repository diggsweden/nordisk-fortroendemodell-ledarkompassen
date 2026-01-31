/**
 * Edit fields tool definition.
 *
 * Allows the AI to suggest values for multiple form fields at once with reasoning.
 * Batch operations reduce API costs when editing multiple fields.
 */

import { tool } from "ai";
import { z } from "zod";

// =============================================================================
// Input Schema
// =============================================================================

/**
 * Single edit operation schema.
 */
const editSchema = z.object({
  fieldName: z.string().describe("Name of the field to edit"),
  suggestedValue: z
    .union([z.string(), z.number(), z.boolean(), z.array(z.string())])
    .describe("The suggested value for the field"),
  reasoning: z.string().describe("Why this value is suggested"),
});

/**
 * Input schema for batch field edits.
 */
const editFieldsInputSchema = z.object({
  edits: z
    .array(editSchema)
    .min(1)
    .describe("Array of field edits to apply. Use this to edit multiple fields in a single call."),
});

// =============================================================================
// Output Schema
// =============================================================================

/**
 * Result for a single field operation - discriminated union on status.
 * When status is "error", the error field is required.
 */
const fieldResultSchema = z.discriminatedUnion("status", [
  z.object({
    fieldName: z.string(),
    status: z.literal("success"),
  }),
  z.object({
    fieldName: z.string(),
    status: z.literal("error"),
    error: z.string(),
  }),
]);

/**
 * Output schema for edit fields results.
 */
const editFieldsOutputSchema = z.object({
  results: z.array(fieldResultSchema),
});

// =============================================================================
// Tool Definition
// =============================================================================

/**
 * Tool for suggesting edits to multiple form fields at once.
 *
 * The AI uses this to recommend values based on context and user input.
 * Returns per-field results for partial failure handling.
 *
 * @example
 * ```
 * // Edit multiple fields in one call
 * editFields({
 *   edits: [
 *     { fieldName: "firstName", suggestedValue: "John", reasoning: "Based on user input" },
 *     { fieldName: "email", suggestedValue: "john@example.com", reasoning: "Standard email format" }
 *   ]
 * })
 * ```
 */
export const editFieldsTool = tool({
  description:
    "Suggest values for one or more form fields. Use this to edit multiple fields efficiently in a single call.",
  inputSchema: editFieldsInputSchema,
  outputSchema: editFieldsOutputSchema,
});

// =============================================================================
// Type Exports
// =============================================================================

export type EditInput = z.infer<typeof editSchema>;
export type EditFieldsInput = z.infer<typeof editFieldsInputSchema>;
export type FieldResult = z.infer<typeof fieldResultSchema>;
export type EditFieldsOutput = z.infer<typeof editFieldsOutputSchema>;
