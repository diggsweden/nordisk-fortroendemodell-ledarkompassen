/**
 * Shared schemas and types for the navigateForm tool.
 *
 * This file contains schemas that are used by both server (tool definition)
 * and client (executor) code.
 */

import { z } from "zod";

// =============================================================================
// Tool Identity
// =============================================================================

/**
 * Tool identifier - used for registry keys and type safety.
 */
export const TOOL_ID = "navigateForm" as const;

// =============================================================================
// Input Schema
// =============================================================================

/**
 * Input schema for form navigation.
 */
export const inputSchema = z.object({
  direction: z
    .enum(["next", "previous", "goto"])
    .describe("Navigation direction"),
  step: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Step number to navigate to (required when direction is 'goto')"),
});

// =============================================================================
// Output Schema
// =============================================================================

/**
 * Output schema for navigation result - discriminated union on status.
 */
export const outputSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("success"),
    step: z.number().describe("The step that was navigated to"),
  }),
  z.object({
    status: z.literal("error"),
    error: z
      .string()
      .describe("Error message describing why navigation failed"),
  }),
]);

// =============================================================================
// Type Exports
// =============================================================================

export type NavigateFormInput = z.infer<typeof inputSchema>;
export type NavigateFormOutput = z.infer<typeof outputSchema>;
