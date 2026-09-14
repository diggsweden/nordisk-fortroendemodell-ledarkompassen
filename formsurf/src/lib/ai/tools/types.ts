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
    /** Page the field is on (multi-page forms only) */
    page: z.number().optional(),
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
  currentPage: z
    .number()
    .optional()
    .describe(
      "The current page the user is on in a wizard form. Omitted when not known or not in a wizard form.",
    ),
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
 * Wizard operations exposed to client tool executors on multi-page forms.
 * Null on single-page forms.
 */
export type WizardToolApi = {
  getCurrentPage: () => number;
  getPageCount: () => number;
  /**
   * Navigate. Forward moves validate the current page and may not pass the
   * highest page the user has reached — a page is opened by advancing onto
   * it, so a tool cannot jump the user over pages they have not seen.
   */
  goToPage: (
    page: number,
  ) => Promise<{ ok: true; page: number } | { ok: false; error: string }>;
  /** Which page a field lives on (undefined for unknown fields) */
  getFieldPage: (fieldId: string) => number | undefined;
};

/**
 * Context passed to client tool executors: field handlers plus the wizard
 * API when the form is multi-page.
 */
export type ClientToolContext = FieldHandlers & {
  wizard: WizardToolApi | null;
};

/**
 * Client tool executor factory type.
 *
 * Takes the client tool context (field handlers plus wizard API) and
 * returns a function that executes the tool. This allows executors to
 * access field handlers and wizard state without React hooks. Executors
 * may be synchronous or asynchronous (e.g. navigation awaits validation).
 *
 * @example
 * ```typescript
 * const executor: ClientToolExecutor<EditFieldsInput, EditFieldsOutput> =
 *   (ctx) => (input) => {
 *     // Use ctx.getHandler() to access fields, ctx.wizard for page state
 *     return { results: [...] };
 *   };
 * ```
 */
export type ClientToolExecutor<TInput, TOutput> = (
  ctx: ClientToolContext,
) => (input: TInput) => TOutput | Promise<TOutput>;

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
