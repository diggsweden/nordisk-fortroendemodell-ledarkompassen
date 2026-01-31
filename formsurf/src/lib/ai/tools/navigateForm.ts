/**
 * Navigate form tool definition.
 *
 * Allows the AI to navigate multi-step forms programmatically.
 */

import { tool } from "ai";
import { z } from "zod";

// =============================================================================
// Input Schema
// =============================================================================

/**
 * Input schema for form navigation.
 */
const navigateFormInputSchema = z.object({
  direction: z
    .enum(["next", "previous", "goto"])
    .describe("Navigation direction"),
  step: z
    .number()
    .optional()
    .describe("Step number to navigate to (required when direction is 'goto')"),
});

// =============================================================================
// Output Schema
// =============================================================================

/**
 * Output schema for navigation result - discriminated union on status.
 */
const navigateFormOutputSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("success"),
    step: z.number().describe("The step that was navigated to"),
  }),
  z.object({
    status: z.literal("error"),
    error: z.string().describe("Error message describing why navigation failed"),
  }),
]);

// =============================================================================
// Tool Definition
// =============================================================================

/**
 * Tool for navigating multi-step forms.
 *
 * Allows the AI to programmatically move between form steps.
 * Returns a structured response for client-side execution.
 *
 * @example
 * ```
 * // Go to next step
 * navigateForm({ direction: "next" })
 *
 * // Go to specific step
 * navigateForm({ direction: "goto", step: 3 })
 * ```
 */
export const navigateFormTool = tool({
  description: "Navigate to a specific step in a multi-step form",
  inputSchema: navigateFormInputSchema,
  outputSchema: navigateFormOutputSchema,
});

// =============================================================================
// Type Exports
// =============================================================================

export type NavigateFormInput = z.infer<typeof navigateFormInputSchema>;
export type NavigateFormOutput = z.infer<typeof navigateFormOutputSchema>;
