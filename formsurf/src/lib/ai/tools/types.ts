/**
 * Shared types for AI tools.
 *
 * These types are used by both server-side tool definitions and client-side executors.
 */

import type { Runtime } from "effect";
import { z } from "zod";

import type { FieldHandlersContextValue } from "@/hooks/types";
import type { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";

// =============================================================================
// Field Result Types
// =============================================================================

/**
 * Zod schema for field operation result - discriminated union on status.
 * When status is "error", the error field is required.
 */
export const fieldResultSchema = z.discriminatedUnion("status", [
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
 * Result type for field operations.
 */
export type FieldResult = z.infer<typeof fieldResultSchema>;

/**
 * Output schema for tools that operate on multiple fields.
 */
export const fieldResultsOutputSchema = z.object({
  results: z.array(fieldResultSchema),
});

/**
 * Output type for tools that operate on multiple fields.
 */
export type FieldResultsOutput = z.infer<typeof fieldResultsOutputSchema>;

// =============================================================================
// Client Tool Executor Types
// =============================================================================

/**
 * Field handlers interface passed to client tool executors.
 * This is a subset of FieldHandlersContextValue needed for tool execution.
 */
export type FieldHandlers = Pick<
  FieldHandlersContextValue,
  "getHandler" | "getAllFieldIds"
>;

/**
 * Client tool executor factory type.
 *
 * Takes field handlers and returns a function that executes the tool.
 * This allows executors to access field handlers without React hooks.
 *
 * @example
 * ```typescript
 * const executor: ClientToolExecutor<EditFieldsInput, EditFieldsOutput> =
 *   (handlers) => (input) => {
 *     // Use handlers.getHandler() to access fields
 *     return { results: [...] };
 *   };
 * ```
 */
export type ClientToolExecutor<TInput, TOutput> = (
  handlers: FieldHandlers,
) => (input: TInput) => TOutput;

// =============================================================================
// Tool Context (Server-side)
// =============================================================================

/**
 * Context passed to tool factories by the ToolRegistry layer.
 *
 * Contains the fiber runtime with FormKnowledgeService available,
 * allowing tools to execute Effect programs via Runtime.runPromise.
 * Tools that don't need server-side Effect execution ignore the context.
 */
export type ToolContext = {
  readonly runtime: Runtime.Runtime<FormKnowledgeService>;
};
