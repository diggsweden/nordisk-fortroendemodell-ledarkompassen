"use client";

/**
 * WizardErrorSummary - what a refusal says out loud.
 *
 * Two things get refused on a wizard: a forward move while the current page
 * has empty required fields, and a submit while any field is invalid (client
 * resolver or server response). Nothing in the UI used to express WHY: the
 * step buttons carry no disabled state, and the only output was the per-field
 * messages appearing at the bottom of each field — on the current page only,
 * since the other pages are hidden.
 *
 * Hence focus, not a live region: a live region can only announce a CHANGE,
 * and a second identical refusal has none to announce. Moving focus is an
 * event in its own right, so it announces on every attempt — which is why
 * `attempt` exists on BlockedNavigation, and why the effect below depends on
 * the whole (freshly allocated) object rather than on its contents.
 *
 * No role="alert" here on purpose: the focus move already announces the
 * container, and some assistive tech would then read it twice. It is a
 * `section` named by its heading and described by its count line (a region,
 * in ARIA terms), so what a screen reader says on focus is deterministic
 * across readers instead of "whatever this one does with a focused generic
 * div".
 *
 * The list is derived from RHF's LIVE errors, filtered to the ids the refusal
 * named — not from a snapshot. A field fixed after the refusal drops off the
 * list at once, and when nothing is left the panel goes away.
 */

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";
import { useFormState } from "react-hook-form";

import {
  type BlockedNavigation,
  useBlockedNavigation,
  useWizard,
} from "@/hooks/use-wizard";
import { fieldAnchorId } from "@/lib/field-anchor";
import type { WizardPage } from "@/lib/form-wizard";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";
import { getStepLabel } from "./wizard-step-label";

type WizardErrorSummaryProps = {
  /** Every field on the form — the source of the question texts listed */
  fieldConfigs: ResolvedFieldConfig[];
};

type MissingField = {
  id: string;
  label: string;
  page: WizardPage | undefined;
};

export function WizardErrorSummary({ fieldConfigs }: WizardErrorSummaryProps) {
  const t = useTranslations("wizard");
  const tForms = useTranslations("forms");
  const { pages, focusField, pageForField } = useWizard();
  const { errors } = useFormState();
  const blocked = useBlockedNavigation();
  const summaryRef = useRef<HTMLElement>(null);
  const headingId = useId();
  const descriptionId = useId();
  const formErrorId = useId();

  const missing: MissingField[] = blocked
    ? blocked.fieldIds
        .filter((id) => id in errors)
        .map((id) => ({
          id,
          // The question text, which is what the user is looking for on the
          // page. The raw id is a last resort and means a field is missing
          // from configs.
          label: fieldConfigs.find((config) => config.id === id)?.label ?? id,
          page: pageForField(id),
        }))
    : [];
  const formError = blocked?.kind === "submit" ? blocked.formError : undefined;
  const hasContent = missing.length > 0 || Boolean(formError);

  // Focus once per refusal, on the render where there is something to
  // focus. A server refusal publishes before its errors reach RHF (the sync
  // effect runs in an ancestor, so it runs later), which means the first
  // render of a refusal can be empty — hence the dependency on `hasContent`
  // and the ref remembering which refusal was already announced.
  const announcedRef = useRef<BlockedNavigation | null>(null);
  useEffect(() => {
    if (!blocked || !hasContent) return;
    if (announcedRef.current === blocked) return;
    announcedRef.current = blocked;
    // Every refusal publishes a new object, so this runs again on the second
    // and third attempt even though the fields listed are unchanged.
    summaryRef.current?.focus();
  }, [blocked, hasContent]);

  if (!blocked || !hasContent) return null;

  const stepLabel = (page: WizardPage) => getStepLabel(page, t, tForms);

  let heading: string;
  let description: string | undefined;
  if (blocked.kind === "navigation") {
    const targetPage = pages[blocked.targetPage - 1];
    const sourcePage = pages[blocked.sourcePage - 1];
    if (!targetPage || !sourcePage) return null;
    heading = t("errorSummary.heading", { step: stepLabel(targetPage) });
    description = t("errorSummary.description", {
      count: missing.length,
      page: sourcePage.title,
    });
  } else {
    heading = t("errorSummary.submitHeading");
    // No count line when nothing is missing. A form-level failure with no
    // rejected field mostly happens AFTER the answers were accepted (the
    // analysis, the store); "N answers are missing" or "the form was
    // rejected" would send the user hunting for a bad answer that does not
    // exist. The failure's own message describes the region instead.
    description =
      missing.length > 0
        ? t("errorSummary.submitDescription", { count: missing.length })
        : undefined;
  }
  const describedBy = [
    description ? descriptionId : null,
    formError ? formErrorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  // Name the step on each item only when the list spans more than one page;
  // on a single page (the common case) the prefix would be noise.
  const pagesSpanned = new Set(missing.map((field) => field.page?.page));
  const prefixSteps = pagesSpanned.size > 1;

  return (
    <section
      ref={summaryRef}
      tabIndex={-1}
      aria-labelledby={headingId}
      aria-describedby={describedBy}
      data-testid="wizard-error-summary"
      className="mb-6 rounded-md border border-digg-error bg-digg-pink-10 p-4 text-digg-error-text"
    >
      <h2 id={headingId} className="text-base font-semibold">
        {heading}
      </h2>
      {description && (
        <p id={descriptionId} className="mt-1 text-sm">
          {description}
        </p>
      )}
      {formError && (
        <p id={formErrorId} className="mt-1 text-sm">
          {formError}
        </p>
      )}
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
                  // focusField opens the field's page if it is hidden and
                  // hands focus to RHF's registered ref.
                  event.preventDefault();
                  void focusField(field.id);
                }}
                className="underline underline-offset-2"
              >
                {prefixSteps && field.page
                  ? t("errorSummary.fieldOnStep", {
                      step: stepLabel(field.page),
                      label: field.label,
                    })
                  : field.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
