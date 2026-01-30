"use client";

/**
 * FormContent - Form fields and submit button.
 *
 * Gets form action state from FormContextProviders via hook.
 * Supports 2-column grid layout with per-field control via gridColumn property.
 */

import React, { type FormEventHandler, useCallback } from "react";

import type { ResolvedFieldConfig } from "@/lib/schemas/types";
import type { GridColumn } from "@/lib/schemas/types";
import { FieldRenderer } from "./field-renderer";
import { useFormActionState } from "./form-context-providers";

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
    case "full":
    default:
      return "md:col-span-2";
  }
}

export function FormContent({ fieldConfigs, submitLabel }: FormContentProps) {
  const { formRef, form, runAction, state, isPending } = useFormActionState();

  const doSubmit = useCallback<FormEventHandler<HTMLFormElement>>(
    (e) => {
      void form.handleSubmit(runAction)(e);
    },
    [form, runAction],
  );

  return (
    <form
      ref={formRef}
      onSubmit={doSubmit}
      className="grid grid-cols-1 md:grid-cols-2 gap-6"
    >
      {fieldConfigs.map((config) => (
        <React.Fragment key={config.name}>
          {/* Render section header if field starts a new section */}
          {config.section && (
            <h2 className="md:col-span-2 text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-4 pb-2 border-b border-zinc-200 dark:border-zinc-700">
              {config.section}
            </h2>
          )}
          <div className={getGridClass(config.gridColumn)}>
            <FieldRenderer config={config} />
          </div>
        </React.Fragment>
      ))}

      {state.message && (
        <div
          role="alert"
          className={`md:col-span-2 rounded-md p-4 text-sm ${
            state.success
              ? "bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-400"
              : "bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-400"
          }`}
        >
          {state.message}
        </div>
      )}

      <div className="md:col-span-2 pt-4">
        <button
          type="submit"
          disabled={isPending}
          className="w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:opacity-50 disabled:cursor-not-allowed dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {isPending ? "Submitting..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
