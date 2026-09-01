"use client";

/**
 * WizardErrorSummary - what a refused forward navigation says out loud.
 *
 * The wizard's forward gate refuses to open the next step while the current
 * one has empty required fields. Nothing in the UI expressed WHY: the step
 * buttons carry no disabled state, and the only output was the per-field
 * messages appearing at the bottom of each field — three identically worded
 * assertive regions announcing "This field is required" in the same
 * millisecond, naming no field, and interrupting each other. On the second
 * attempt they were already on screen, so nothing changed and the whole
 * interaction was silent.
 *
 * Hence focus, not a live region: a live region can only announce a CHANGE,
 * and a second identical refusal has none to announce. Moving focus is an
 * event in its own right, so it announces on every attempt — which is why
 * `attempt` exists on BlockedNavigation, and why the effect below depends on
 * the whole (freshly allocated) object rather than on its contents.
 *
 * No role="alert" here on purpose: the focus move already announces the
 * container, and some assistive tech would then read it twice.
 */

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { useFormContext } from "react-hook-form";

import { useBlockedNavigation, useWizard } from "@/hooks/use-wizard";
import { fieldAnchorId } from "@/lib/field-anchor";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";
import { getStepLabel } from "./wizard-step-label";

type WizardErrorSummaryProps = {
  /** Every field on the form — the source of the question texts listed */
  fieldConfigs: ResolvedFieldConfig[];
};

export function WizardErrorSummary({ fieldConfigs }: WizardErrorSummaryProps) {
  const t = useTranslations("wizard");
  const tForms = useTranslations("forms");
  const { pages } = useWizard();
  const { setFocus } = useFormContext();
  const blocked = useBlockedNavigation();
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!blocked) return;
    // Every refusal publishes a new object, so this runs again on the second
    // and third attempt even though the fields listed are unchanged.
    summaryRef.current?.focus();
  }, [blocked]);

  if (!blocked) return null;

  const targetPage = pages[blocked.targetPage - 1];
  const sourcePage = pages[blocked.sourcePage - 1];
  if (!targetPage || !sourcePage) return null;

  const labels = new Map(fieldConfigs.map((config) => [config.id, config]));
  const missing = blocked.fieldIds.map((id) => ({
    id,
    // The question text, which is what the user is looking for on the page.
    // The raw id is a last resort and means a field is missing from configs.
    label: labels.get(id)?.label ?? id,
  }));

  return (
    <div
      ref={summaryRef}
      tabIndex={-1}
      data-testid="wizard-error-summary"
      className="mb-6 rounded-md border border-digg-error bg-digg-pink-10 p-4 text-digg-error"
    >
      <h2 className="text-base font-semibold">
        {t("errorSummary.heading", {
          step: getStepLabel(targetPage, t, tForms),
        })}
      </h2>
      <p className="mt-1 text-sm">
        {t("errorSummary.description", {
          count: missing.length,
          page: sourcePage.title,
        })}
      </p>
      {missing.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {missing.map((field) => (
            <li key={field.id}>
              <a
                href={`#${fieldAnchorId(field.id)}`}
                onClick={(event) => {
                  // The href is the honest destination (and what a hover or a
                  // copied link shows), but following it would only scroll:
                  // the wrapper is not focusable, and for a radio group or a
                  // select the control to land on is not the wrapper anyway.
                  // RHF focuses the field's own registered ref instead.
                  event.preventDefault();
                  setFocus(field.id);
                }}
                className="underline underline-offset-2"
              >
                {field.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
