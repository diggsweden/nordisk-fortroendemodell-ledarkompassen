/**
 * Shared schemas and types for the highlightFields tool.
 *
 * This file contains schemas that are used by both server (tool definition)
 * and client (executor) code.
 */

import { z } from "zod";

import { fieldResultsOutputSchema } from "../types";

// =============================================================================
// Tool Identity
// =============================================================================

/**
 * Tool identifier - used for registry keys and type safety.
 */
export const TOOL_ID = "highlightFields" as const;

// =============================================================================
// Input Schema
// =============================================================================

/**
 * Single highlight operation schema.
 */
export const highlightSchema = z.object({
  fieldName: z.string().describe("Name of the field to highlight"),
  message: z.string().describe("Message to display with the highlight"),
});

/**
 * Input schema for batch field highlights.
 */
export const inputSchema = z.object({
  highlights: z
    .array(highlightSchema)
    .min(1)
    .describe(
      "Array of fields to highlight. Use this to highlight multiple fields in a single call.",
    ),
});

// =============================================================================
// Output Schema
// =============================================================================

/**
 * Output schema for highlight fields results.
 * Re-exports the shared field results schema.
 */
export const outputSchema = fieldResultsOutputSchema;

// =============================================================================
// Type Exports
// =============================================================================

export type HighlightInput = z.infer<typeof highlightSchema>;
export type HighlightFieldsInput = z.infer<typeof inputSchema>;
export type HighlightFieldsOutput = z.infer<typeof outputSchema>;
