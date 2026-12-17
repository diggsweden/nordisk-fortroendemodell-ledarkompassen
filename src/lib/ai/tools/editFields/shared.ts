/**
 * Shared schemas and types for the editFields tool.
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
export const TOOL_ID = "editFields" as const;

// =============================================================================
// Input Schema
// =============================================================================

/**
 * Single edit operation schema.
 */
export const editSchema = z.object({
  fieldName: z.string().describe("Name of the field to edit"),
  suggestedValue: z
    .union([z.string(), z.number(), z.boolean(), z.array(z.string())])
    .describe(
      "The suggested value for the field. For select/radio/checkbox-group, return the option value (ID), not the label.",
    ),
  reasoning: z
    .string()
    .describe(
      "Why this value is suggested. For select/radio/checkbox-group, explain using the option label, not the value (ID).",
    ),
});

/**
 * Input schema for batch field edits.
 */
export const inputSchema = z.object({
  edits: z
    .array(editSchema)
    .min(1)
    .describe(
      "Array of field edits to apply. Use this to edit multiple fields in a single call.",
    ),
});

// =============================================================================
// Output Schema
// =============================================================================

/**
 * Output schema for edit fields results.
 * Re-exports the shared field results schema.
 */
export const outputSchema = fieldResultsOutputSchema;

// =============================================================================
// Type Exports
// =============================================================================

export type EditInput = z.infer<typeof editSchema>;
export type EditFieldsInput = z.infer<typeof inputSchema>;
export type EditFieldsOutput = z.infer<typeof outputSchema>;
