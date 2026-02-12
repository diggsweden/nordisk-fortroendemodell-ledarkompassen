/**
 * Edit fields tool - server definition.
 *
 * Allows the AI to suggest values for multiple form fields at once with reasoning.
 * Batch operations reduce API costs when editing multiple fields.
 */

import { tool } from "ai";

import type { ToolContext } from "../types";

import { inputSchema, outputSchema } from "./shared";

/**
 * Tool for suggesting edits to multiple form fields at once.
 *
 * The AI uses this to recommend values based on context and user input.
 * Returns per-field results for partial failure handling.
 *
 * This is a client-executed tool - no execute function here.
 * The client executor is in ./client.tsx.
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
  description: "Suggest values for one or more form fields.",
  inputSchema,
  outputSchema,
});

/**
 * Factory for the editFields tool.
 * Client-executed — context is unused but signature is uniform.
 */
export const create = (_ctx: ToolContext) => editFieldsTool;
