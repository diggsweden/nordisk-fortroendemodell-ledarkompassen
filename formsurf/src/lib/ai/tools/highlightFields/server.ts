/**
 * Highlight fields tool - server definition.
 *
 * Allows the AI to draw user attention to multiple form fields at once.
 * Batch operations reduce API costs when highlighting multiple fields.
 */

import { tool } from "ai";

import type { ToolContext } from "../types";

import { inputSchema, outputSchema } from "./shared";

/**
 * Tool for highlighting multiple form fields at once.
 *
 * The AI uses this to draw user attention to specific fields.
 * Returns per-field results for partial failure handling.
 *
 * This is a client-executed tool - no execute function here.
 * The client executor is in ./client.tsx.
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
  description: "Highlight one or more form fields to draw user attention.",
  inputSchema,
  outputSchema,
});

/**
 * Factory for the highlightFields tool.
 * Client-executed — context is unused but signature is uniform.
 */
export const create = (_ctx: ToolContext) => highlightFieldsTool;
