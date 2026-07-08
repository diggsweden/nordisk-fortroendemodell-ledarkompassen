"use client";

/**
 * FormContent - Form fields and submit button.
 *
 * Gets form action state from FormContextProviders via hook.
 * Supports 2-column grid layout with per-field control via gridColumn property.
 */

import { InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import React, { type SubmitEventHandler, useCallback, useMemo } from "react";
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import type { GridColumn, ResolvedFieldConfig } from "@/lib/schemas/types";
import { Button } from "../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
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
  const tForms = useTranslations("forms");

  // Resolve analysisError code to a translated user-friendly message.
  // Falls back to UNKNOWN_ERROR for any unrecognised code.
  const errorMessage = state.analysisError
    ? tCommon(
        `errors.${ERROR_CODES.has(state.analysisError) ? state.analysisError : "UNKNOWN_ERROR"}`,
      )
    : state.message;

  const numberingMap = useMemo(() => {
    const map = new Map<
      string,
      {
        categoryIndex: number;
        categoryTotal: number;
        questionIndex: number;
        questionTotal: number;
      }
    >();
    const sections: { fields: ResolvedFieldConfig[] }[] = [];
    let currentGroup: { fields: ResolvedFieldConfig[] } | null = null;

    for (const config of fieldConfigs) {
      if (config.section) {
        currentGroup = { fields: [config] };
        sections.push(currentGroup);
      } else if (currentGroup) {
        currentGroup.fields.push(config);
      }
    }

    const promptSections = sections.slice(1);
    const categoryTotal = promptSections.length;

    for (let catIdx = 0; catIdx < promptSections.length; catIdx++) {
      const section = promptSections[catIdx];
      const questionTotal = section.fields.length;
      for (let qIdx = 0; qIdx < section.fields.length; qIdx++) {
        map.set(section.fields[qIdx].id, {
          categoryIndex: catIdx + 1,
          categoryTotal,
          questionIndex: qIdx + 1,
          questionTotal,
        });
      }
    }

    return map;
  }, [fieldConfigs]);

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
      {state.errors &&
        Object.keys(state.errors).length > 0 &&
        !state.message &&
        !state.analysisError && (
          <div
            role="alert"
            className="md:col-span-2 rounded-md p-4 text-sm bg-digg-pink-10 text-digg-error"
          >
            {tCommon("errors.VALIDATION_ERROR")}
          </div>
        )}
      {fieldConfigs.map((config) => {
        const numbering = numberingMap.get(config.id);
        return (
          <React.Fragment key={config.id}>
            {config.section && (
              <h2 className="md:col-span-2 text-xl font-medium text-brown-800 mt-4 pb-2 border-b border-brown-400">
                {numbering && (
                  <span className="text-sm font-normal text-digg-brown-50 block mb-1">
                    {tForms("numbering.categoryOf", {
                      index: numbering.categoryIndex,
                      total: numbering.categoryTotal,
                    })}
                  </span>
                )}
                <span className="inline-flex items-center gap-2">
                  {config.section}
                  {config.sectionDescription && (
                    <Popover>
                      <PopoverTrigger
                        aria-label={tForms("sectionInfo.label")}
                        className="inline-flex items-center justify-center rounded-full text-digg-brown-50 hover:text-brown-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        type="button"
                      >
                        <InfoIcon className="size-4" />
                      </PopoverTrigger>
                      <PopoverContent
                        side="top"
                        align="start"
                        className="max-w-sm text-sm leading-relaxed"
                      >
                        {config.sectionDescription}
                      </PopoverContent>
                    </Popover>
                  )}
                </span>
              </h2>
            )}
            <div className={getGridClass(config.gridColumn)}>
              {numbering && (
                <span className="text-sm text-digg-brown-50">
                  {tForms("numbering.questionOf", {
                    index: numbering.questionIndex,
                    total: numbering.questionTotal,
                  })}
                </span>
              )}
              <FieldRenderer config={config} />
            </div>
          </React.Fragment>
        );
      })}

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
