"use client";

/**
 * FormContent - Form fields and submit button.
 *
 * Gets form action state from FormContextProviders via hook.
 * Supports 2-column grid layout with per-field control via gridColumn property.
 */

import { useTranslations } from "next-intl";
import React, { type SubmitEventHandler, useCallback } from "react";
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import type { GridColumn, ResolvedFieldConfig } from "@/lib/schemas/types";
import { Button } from "../ui/button";
import { FieldRenderer } from "./field-renderer";
import { useFormActionState } from "./form-context-providers";
import { SubmissionProgressModal } from "./submission-progress-modal";

type FormContentProps = {
  fieldConfigs: ResolvedFieldConfig[];
  submitLabel: string;
};

/**
 * Get Tailwind grid classes based on gridColumn setting.
 * - "full" or undefined: spans both columns (col-span-2)
 * - "half": takes one column (col-span-1)
 * - "start": first column only (col-start-1 col-span-1)
 * - "end": second column only (col-start-2 col-span-1)
 */
function getGridClass(gridColumn?: GridColumn): string {
  switch (gridColumn) {
    case "half":
      return "md:col-span-1";
    case "start":
      return "md:col-start-1 md:col-span-1";
    case "end":
      return "md:col-start-2 md:col-span-1";
    default:
      return "md:col-span-2";
  }
}

/**
 * Known error codes returned by server actions.
 * Each code maps to a translation key under common.errors.
 */
const ERROR_CODES = new Set([
  "ANALYSIS_ERROR",
  "VALIDATION_ERROR",
  "GUARDRAIL_ERROR",
  "STORAGE_ERROR",
  "NOT_FOUND_ERROR",
]);

export function FormContent({ fieldConfigs, submitLabel }: FormContentProps) {
  const { formRef, form, runAction, state, isPending } = useFormActionState();
  const { hasPendingSuggestions } = useFieldHandlers();
  const tCommon = useTranslations("common");

  // Resolve analysisError code to a translated user-friendly message.
  // Falls back to UNKNOWN_ERROR for any unrecognised code.
  const errorMessage = state.analysisError
    ? tCommon(
        `errors.${ERROR_CODES.has(state.analysisError) ? state.analysisError : "UNKNOWN_ERROR"}`,
      )
    : state.message;

  const doSubmit = useCallback<SubmitEventHandler<HTMLFormElement>>(
    (e) => {
      if (hasPendingSuggestions()) {
        e.preventDefault();
        alert(tCommon("pendingSuggestions"));
        return;
      }
      void form.handleSubmit(runAction)(e);
    },
    [form, runAction, hasPendingSuggestions, tCommon],
  );

  return (
    <form
      ref={formRef}
      onSubmit={doSubmit}
      name="fortroendemodellen"
      className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-8"
    >
      <SubmissionProgressModal pendingOpen={isPending} />
      {fieldConfigs.map((config) => (
        <React.Fragment key={config.id}>
          {/* Render section header if field starts a new section */}
          {config.section && (
            <h2 className="md:col-span-2 text-xl font-medium text-brown-800 mt-4 pb-2 border-b border-brown-400">
              {config.section}
            </h2>
          )}
          <div className={getGridClass(config.gridColumn)}>
            <FieldRenderer config={config} />
          </div>
        </React.Fragment>
      ))}

      {(state.message || state.analysisError) && (
        <div
          role="alert"
          className={`md:col-span-2 rounded-md p-4 text-sm ${
            state.success
              ? "bg-green-50 text-green-800"
              : "bg-red-50 text-red-800"
          }`}
        >
          {errorMessage}
        </div>
      )}

      <div className="md:col-span-2 pt-4">
        <Button type="submit" disabled={isPending} className="align-self-end">
          {isPending ? tCommon("loading") : submitLabel}
        </Button>
      </div>
    </form>
  );
}
