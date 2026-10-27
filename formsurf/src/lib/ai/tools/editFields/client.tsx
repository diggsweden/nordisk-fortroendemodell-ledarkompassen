"use client";

/**
 * Edit fields tool - client executor.
 *
 * Executes editFields tool calls by applying suggested values to form fields.
 */

import { containsPiiPlaceholder } from "@/lib/privacy/pii-placeholders";
import type { ClientToolExecutor, FieldHandlers, FieldResult } from "../types";
import type { EditFieldsInput, EditFieldsOutput } from "./shared";

/**
 * Build error message with available fields for better AI feedback.
 */
function fieldNotFoundError(fieldId: string, handlers: FieldHandlers): string {
  const available = handlers.getAllFieldIds().join(", ");
  return `fieldId "${fieldId}" not found. Available fields: ${available || "none"}`;
}

/**
 * Client executor for the editFields tool.
 *
 * Takes the client tool context and returns a function that processes edit
 * requests. Each edit is applied independently, allowing partial success.
 */
export const executor: ClientToolExecutor<EditFieldsInput, EditFieldsOutput> =
  (ctx) => (input) => {
    const results: FieldResult[] = input.edits.map((edit) => {
      const handler = ctx.getHandler(edit.fieldName);

      if (!handler) {
        return {
          fieldName: edit.fieldName,
          status: "error" as const,
          error: fieldNotFoundError(edit.fieldName, ctx),
        };
      }

      // The model only ever sees masked identifiers. Writing a placeholder
      // back into a field would replace the user's real value with it.
      if (containsPiiPlaceholder(edit.suggestedValue)) {
        return {
          fieldName: edit.fieldName,
          status: "error" as const,
          error:
            "suggestedValue contains a masked personal identifier such as [EMAIL], [PHONE], [PERSONAL_ID], [IBAN] or [CARD]. These are removed before messages reach you and cannot be suggested as field values.",
        };
      }

      handler.suggestEdit(edit.suggestedValue, edit.reasoning);

      const page = ctx.wizard?.getFieldPage(edit.fieldName);
      if (ctx.wizard && page !== undefined) {
        return {
          fieldName: edit.fieldName,
          status: "success" as const,
          page,
        };
      }
      return { fieldName: edit.fieldName, status: "success" as const };
    });

    const returnValue: EditFieldsOutput = { results };
    if (ctx.wizard) {
      returnValue.currentPage = ctx.wizard.getCurrentPage();
    }
    return returnValue;
  };
