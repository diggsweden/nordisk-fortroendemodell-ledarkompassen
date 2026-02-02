/**
 * Navigate form tool - server definition.
 *
 * Allows the AI to navigate multi-step forms programmatically.
 */

import { tool } from "ai";

import { inputSchema, outputSchema } from "./shared";

/**
 * Tool for navigating multi-step forms.
 *
 * Allows the AI to programmatically move between form steps.
 * Returns a structured response for client-side execution.
 *
 * This is a client-executed tool - no execute function here.
 * The client executor is in ./client.tsx.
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
  inputSchema,
  outputSchema,
});
