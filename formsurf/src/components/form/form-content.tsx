"use client";

/**
 * FormContent - Form fields and submit button.
 *
 * Gets form action state from FormContextProviders via hook.
 * Supports 2-column grid layout with per-field control via gridColumn property.
 */

import { useTranslations } from "next-intl";
import React, {
  type FormEventHandler,
  useCallback,
  useEffect,
  useState,
} from "react";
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

export function FormContent({ fieldConfigs, submitLabel }: FormContentProps) {
  const { formRef, form, runAction, state, isPending } = useFormActionState();
  const tCommon = useTranslations("common");
  const [debugModalOpenRequested, setDebugModalOpenRequested] = useState(false);

  useEffect(() => {
    // Dev-only: show the modal without submitting by adding `?debugSubmitModal=1` to the URL.
    if (process.env.NODE_ENV !== "development") return;
    const params = new URLSearchParams(window.location.search);
    const enabled =
      params.get("debugSubmitModal") === "1" || params.has("debugSubmitModal");
    if (enabled) {
      setDebugModalOpenRequested(true);
    }
  }, []);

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
      name="fortroendemodellen"
      className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-8"
    >
      <SubmissionProgressModal
        pendingOpen={isPending}
        debugOpenRequested={debugModalOpenRequested}
      />
      {fieldConfigs.map((config) => (
        <React.Fragment key={config.name}>
          {/* Render section header if field starts a new section */}
          {config.section && (
            <h2 className="md:col-span-2 text-xl font-medium text-brown-800 dark:text-zinc-100 mt-4 pb-2 border-b border-brown-400 dark:border-zinc-700">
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
              ? "bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-400"
              : "bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-400"
          }`}
        >
          {state.analysisError ?? state.message}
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
