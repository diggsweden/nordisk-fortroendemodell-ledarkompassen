/**
 * Highlight fields tool definition.
 *
 * Allows the AI to draw user attention to multiple form fields at once.
 * Batch operations reduce API costs when highlighting multiple fields.
 */

import { tool } from "ai";
import { z } from "zod";

// =============================================================================
// Input Schema
// =============================================================================

/**
 * Single highlight operation schema.
 */
const highlightSchema = z.object({
  fieldName: z.string().describe("Name of the field to highlight"),
  message: z.string().describe("Message to display with the highlight"),
});

/**
 * Input schema for batch field highlights.
 */
const highlightFieldsInputSchema = z.object({
  highlights: z
    .array(highlightSchema)
    .min(1)
    .describe("Array of fields to highlight. Use this to highlight multiple fields in a single call."),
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
 * Output schema for highlight fields results.
 */
const highlightFieldsOutputSchema = z.object({
  results: z.array(fieldResultSchema),
});

// =============================================================================
// Tool Definition
// =============================================================================

/**
 * Tool for highlighting multiple form fields at once.
 *
 * The AI uses this to draw user attention to specific fields.
 * Returns per-field results for partial failure handling.
 *
 * @example
 * ```
 * // Highlight multiple fields in one call
 * highlightFields({
 *   highlights: [
 *     { fieldName: "email", message: "Please verify your email address" },
 *     { fieldName: "phone", message: "Phone number is required for verification" }
 *   ]
 * })
 * ```
 */
export const highlightFieldsTool = tool({
  description:
    "Highlight one or more form fields to draw user attention. Use this to highlight multiple fields efficiently in a single call.",
  inputSchema: highlightFieldsInputSchema,
  outputSchema: highlightFieldsOutputSchema,
});

// =============================================================================
// Type Exports
// =============================================================================

export type HighlightInput = z.infer<typeof highlightSchema>;
export type HighlightFieldsInput = z.infer<typeof highlightFieldsInputSchema>;
export type FieldResult = z.infer<typeof fieldResultSchema>;
export type HighlightFieldsOutput = z.infer<typeof highlightFieldsOutputSchema>;
