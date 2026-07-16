"use client";

/**
 * Highlight fields tool - client executor.
 *
 * Executes highlightFields tool calls by highlighting form fields.
 */

import type { ClientToolExecutor, FieldHandlers, FieldResult } from "../types";
import type { HighlightFieldsInput, HighlightFieldsOutput } from "./shared";

/**
 * Build error message with available fields for better AI feedback.
 */
function fieldNotFoundError(fieldId: string, handlers: FieldHandlers): string {
  const available = handlers.getAllFieldIds().join(", ");
  return `fieldId "${fieldId}" not found. Available fields: ${available || "none"}`;
}

/**
 * Client executor for the highlightFields tool.
 *
 * Takes the client tool context and returns a function that processes
 * highlight requests. Each highlight is applied independently, allowing
 * partial success.
 */
export const executor: ClientToolExecutor<
  HighlightFieldsInput,
  HighlightFieldsOutput
> = (ctx) => (input) => {
  const results: FieldResult[] = input.highlights.map((highlight) => {
    const handler = ctx.getHandler(highlight.fieldName);

    if (!handler) {
      return {
        fieldName: highlight.fieldName,
        status: "error" as const,
        error: fieldNotFoundError(highlight.fieldName, ctx),
      };
    }

    // TODO: Pass message to highlight() when supported
    handler.highlight();
    return { fieldName: highlight.fieldName, status: "success" as const };
  });

  const returnValue: HighlightFieldsOutput = { results };

  if (ctx.wizard) {
    returnValue.currentPage = ctx.wizard.getCurrentPage();
  }

  return returnValue;
};
