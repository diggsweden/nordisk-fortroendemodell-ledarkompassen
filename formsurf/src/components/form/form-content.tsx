"use client";

/**
 * FormContent - Form fields and submit button.
 *
 * Gets form action state from FormContextProviders via hook.
 * Supports 2-column grid layout with per-field control via gridColumn property.
 */

import { InfoIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import React, {
  Fragment,
  type SubmitEventHandler,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { FieldErrors } from "react-hook-form";
import type { FormId } from "@/forms/form-ids";
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import { useOptionalWizard, useWizard } from "@/hooks/use-wizard";
import {
  buildFormStepEvent,
  pushFormStep,
} from "@/lib/analytics/form-step-event";
import { getAnalyticsFormName } from "@/lib/form-hosts";
import type { WizardPage } from "@/lib/form-wizard";
import type { GridColumn, ResolvedFieldConfig } from "@/lib/schemas/types";
import { Button } from "../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { FieldRenderer } from "./field-renderer";
import { useFormActionState, useFormId } from "./form-context-providers";
import { SubmissionProgressModal } from "./submission-progress-modal";
import { WizardControls, WizardPageIndicator } from "./wizard-nav";

type FormContentProps = {
  fieldConfigs: ResolvedFieldConfig[];
  submitLabel: string;
  /** Wizard pages from prepareWizardPages; absent renders the single-page layout */
  pages?: WizardPage[];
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

/**
 * Info popover shown next to a section/page title when a description exists.
 * Shared by the wizard and single-page layouts.
 */
function SectionInfoPopover({ description }: { description: string }) {
  const tForms = useTranslations("forms");

  return (
    <Popover>
      <PopoverTrigger
        aria-label={tForms("sectionInfo.label")}
        className="inline-flex cursor-pointer items-center justify-center rounded-full text-digg-brown-100 hover:text-brown-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        type="button"
      >
        <InfoIcon className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="max-w-sm text-sm leading-relaxed"
      >
        {description}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Wizard page rendering. All pages stay MOUNTED (inactive pages are
 * display:none via className) so RHF registration, field handlers and
 * pending AI suggestions survive page changes.
 */
function WizardPages({
  pages,
  fieldConfigs,
}: {
  pages: WizardPage[];
  fieldConfigs: ResolvedFieldConfig[];
}) {
  const tForms = useTranslations("forms");
  const tWizard = useTranslations("wizard");
  const { currentPage, shouldScrollOnLand } = useWizard();
  const configById = useMemo(
    () => new Map(fieldConfigs.map((c) => [c.id, c])),
    [fieldConfigs],
  );

  // Scroll to the active page heading and focus it on page change (skip
  // initial mount).
  //
  // The scroll is explicit rather than left to focus(), which scrolls with
  // "nearest" alignment: after swapping a long page for a short one the
  // document shrinks, the browser clamps scrollTop, and the heading is left
  // mid-screen with focus() considering it "in view" already.
  //
  // But only when the heading is actually off-screen. On desktop the heading
  // usually stays put across a page swap, and animating a scroll that has
  // nowhere to go reads as jank — the content changes, then the page slides.
  const previousPageRef = useRef(currentPage);
  useEffect(() => {
    if (previousPageRef.current !== currentPage) {
      previousPageRef.current = currentPage;
      const heading = document.getElementById(
        `wizard-page-heading-${currentPage}`,
      );
      const box = heading?.getBoundingClientRect();
      const isVisible = box && box.top >= 0 && box.bottom <= window.innerHeight;

      if (shouldScrollOnLand() && !isVisible) {
        heading?.scrollIntoView({
          block: "start",
          // "auto" (the default) is instant — smooth has to be asked for, and
          // has to be given up again when the user asks for reduced motion.
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "auto"
            : "smooth",
        });
      }
      // preventScroll always: any scroll above is deliberate, and step-click
      // navigation must not scroll at all.
      heading?.focus({ preventScroll: true });
    }
  }, [currentPage, shouldScrollOnLand]);

  const activePage = pages[currentPage - 1];

  // Report each landing on a numbered step to Matomo, including the first
  // page on load. The ref keeps re-renders (and Strict Mode's effect replay)
  // from pushing the same landing twice.
  const formId = useFormId() as FormId;
  const locale = useLocale();
  const reportedPageRef = useRef<number | null>(null);
  useEffect(() => {
    if (reportedPageRef.current === currentPage) return;
    reportedPageRef.current = currentPage;
    if (activePage?.numberedIndex == null) return;
    pushFormStep(
      buildFormStepEvent({
        formId,
        locale,
        step: activePage.numberedIndex,
        title: activePage.title,
      }),
    );
  }, [currentPage, activePage, formId, locale]);

  return (
    <>
      {/* Screen-reader announcement of page changes */}
      <output aria-live="polite" aria-atomic="true" className="sr-only">
        {tWizard("pageChanged", {
          index: currentPage,
          total: pages.length,
          title: activePage?.title ?? "",
        })}
      </output>
      {pages.map((page) => (
        <section
          key={page.page}
          aria-labelledby={`wizard-page-heading-${page.page}`}
          data-wizard-page={page.page}
          // `hidden` (not just a utility class) so suggestion review can
          // detect off-current-page fields via `closest("[hidden]")` and skip
          // them — review is scoped to the visible page.
          hidden={page.page !== currentPage}
          className="grid grid-cols-1 md:grid-cols-2 gap-6"
        >
          <h2
            id={`wizard-page-heading-${page.page}`}
            tabIndex={-1}
            // The ring is deliberately kept. This heading takes focus
            // programmatically on page change, so :focus-visible matches only
            // when the move came from the keyboard — exactly the case where a
            // keyboard user needs to see where focus landed.
            className="md:col-span-2 text-xl font-medium text-brown-800 mt-4 pb-2 border-b border-brown-400"
          >
            {page.numberedIndex !== null && (
              <span className="text-sm font-normal text-digg-brown-100 block mb-1">
                {tForms("numbering.stepOf", {
                  index: page.numberedIndex,
                  total: page.numberedTotal,
                })}
              </span>
            )}
            <span className="inline-flex items-center gap-2">
              {page.title}
              {page.description && (
                <SectionInfoPopover description={page.description} />
              )}
            </span>
          </h2>
          {page.sections.map((section, sectionIdx) => (
            <Fragment key={section.key}>
              {page.sections.length > 1 && sectionIdx > 0 && (
                <h3 className="md:col-span-2 text-lg font-medium text-brown-800 mt-2">
                  {section.title}
                </h3>
              )}
              {section.fieldIds.map((fieldId, qIdx) => {
                const config = configById.get(fieldId);
                if (!config) return null;
                return (
                  <div
                    key={fieldId}
                    className={getGridClass(config.gridColumn)}
                  >
                    {section.numbered && (
                      <span className="text-sm text-digg-brown-100">
                        {tForms("numbering.questionOf", {
                          index: qIdx + 1,
                          total: section.fieldIds.length,
                        })}
                      </span>
                    )}
                    <FieldRenderer config={config} />
                  </div>
                );
              })}
            </Fragment>
          ))}
        </section>
      ))}
    </>
  );
}

export function FormContent({
  fieldConfigs,
  submitLabel,
  pages,
}: FormContentProps) {
  const { formRef, form, runAction, state, isPending } = useFormActionState();
  const { hasPendingSuggestions } = useFieldHandlers();
  // Optional: the single-page layout renders without wizard context.
  const wizard = useOptionalWizard();
  const tCommon = useTranslations("common");
  const tForms = useTranslations("forms");

  // Matomo Form Analytics tracks by <form name>; each product must report
  // under its own label, not a shared hardcoded one.
  const formName = getAnalyticsFormName(useFormId());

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

  // Field to focus once the page holding it is on screen. Set by the submit
  // rejection handler, consumed by the effect below — the field cannot be
  // focused in the same turn, since the page it lives on is still `hidden`
  // until React commits the navigation.
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);

  // Runs AFTER WizardPages' page-change effect (child effects first), so the
  // field wins over the landing focus the heading would otherwise take.
  useEffect(() => {
    if (!pendingFocus) return;
    setPendingFocus(null);

    form.setFocus(pendingFocus);
  }, [pendingFocus, form]);

  /**
   * Move the user to the first page holding a rejected field.
   *
   * RHF's own focus management cannot do this. `handleSubmit` walks every
   * mounted field in register order and stops at the first one carrying an
   * error whose ref exposes `focus` — on a wizard that is an off-page field,
   * where focus() is a no-op inside the `hidden` subtree. The attempt is
   * spent and no visible field gets one, which is why a rejected submit
   * otherwise leaves focus sitting on the submit button.
   *
   * The stepper is deliberately left alone: its badges read
   * `useFormState().errors`, so every page holding bad data stays flagged
   * while the user is moved to the first of them.
   */
  const revealFirstError = useCallback(
    async (errors: FieldErrors) => {
      // Single-page layout hides nothing, so RHF's own focus already works.
      if (!wizard) return;

      const firstErrorOn = (page: WizardPage) =>
        page.fieldIds.find((id) => errors[id]);

      // The current page wins. If it has rejected fields of its own the user
      // is already standing where the work is, and its errors are on screen —
      // moving them off it would hide what they were just shown. Earlier
      // pages stay flagged on the stepper for them to go back to.
      const current = wizard.pages[wizard.getCurrentPage() - 1];
      const onCurrentPage = current && firstErrorOn(current);
      if (onCurrentPage) {
        setPendingFocus(onCurrentPage);
        return;
      }

      // Nothing to act on here, so go to the first page that has something.
      for (const page of wizard.pages) {
        const fieldId = firstErrorOn(page);
        if (!fieldId) continue;
        // Always a backward move (submit lives on the last page, and it is
        // clean or we would have stayed), so the forward gate — which would
        // re-reject the page being left — never applies.
        await wizard.goToPage(page.page);
        setPendingFocus(fieldId);
        return;
      }
    },
    [wizard],
  );

  const doSubmit = useCallback<SubmitEventHandler<HTMLFormElement>>(
    (e) => {
      if (hasPendingSuggestions()) {
        e.preventDefault();
        alert(tCommon("pendingSuggestions"));
        return;
      }
      void form.handleSubmit(runAction, (errors) => {
        void revealFirstError(errors);
      })(e);
    },
    [form, runAction, hasPendingSuggestions, tCommon, revealFirstError],
  );

  // noValidate on both layouts: every wizard page stays MOUNTED, inactive
  // ones carrying a real `hidden` attribute, and the browser's constraint
  // validation walks EVERY control in the form — hidden ones included —
  // before the submit event fires. An empty `required` field on an off-screen
  // page therefore aborts the submission, and since the browser can neither
  // focus nor annotate a hidden control, it aborts in total silence: doSubmit
  // never runs, no resolver, no error, nothing. RHF + Zod own validation
  // instead; `required` stays on the fields, carrying the obligatory status
  // to assistive tech.
  //
  // Guard on length too: WizardProvider renders children WITHOUT wizard
  // context for an empty pages array, so WizardPages' useWizard would throw
  // if we branched on `pages` alone.
  //
  // Enter-key note: on non-last wizard pages the form has no submit button,
  // so implicit Enter submission is inert UNLESS a page's only field is a
  // single-line text input (browsers still submit implicitly then). No
  // current wizard page is shaped like that (textareas + radios); if such a
  // page is ever added before the last one, Enter there would submit the
  // WHOLE form early — intercept it in doSubmit or the page markup.
  if (pages && pages.length > 0) {
    return (
      <form ref={formRef} onSubmit={doSubmit} name={formName} noValidate>
        <SubmissionProgressModal pendingOpen={isPending} />
        <WizardPageIndicator />
        {state.errors &&
          Object.keys(state.errors).length > 0 &&
          !state.message &&
          !state.analysisError && (
            <div
              role="alert"
              className="mb-6 rounded-md p-4 text-sm bg-digg-pink-10 text-digg-error-text"
            >
              {tCommon("errors.VALIDATION_ERROR")}
            </div>
          )}
        <WizardPages pages={pages} fieldConfigs={fieldConfigs} />
        {(state.message || state.analysisError) && (
          <div
            role="alert"
            className={`mt-6 rounded-md p-4 text-sm ${
              state.success
                ? "bg-digg-green-10 text-digg-green-100"
                : "bg-digg-pink-10 text-digg-error-text"
            }`}
          >
            {errorMessage}
          </div>
        )}
        <WizardControls
          submitButton={
            <Button
              type="submit"
              disabled={isPending}
              data-testid="wizard-submit"
            >
              {isPending ? tCommon("loading") : submitLabel}
            </Button>
          }
        />
      </form>
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={doSubmit}
      name={formName}
      noValidate
      className="grid grid-cols-1 md:grid-cols-2 gap-6"
    >
      <SubmissionProgressModal pendingOpen={isPending} />
      {state.errors &&
        Object.keys(state.errors).length > 0 &&
        !state.message &&
        !state.analysisError && (
          <div
            role="alert"
            className="md:col-span-2 rounded-md p-4 text-sm bg-digg-pink-10 text-digg-error-text"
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
                  <span className="text-sm font-normal text-digg-brown-100 block mb-1">
                    {tForms("numbering.categoryOf", {
                      index: numbering.categoryIndex,
                      total: numbering.categoryTotal,
                    })}
                  </span>
                )}
                <span className="inline-flex items-center gap-2">
                  {config.section}
                  {config.sectionDescription && (
                    <SectionInfoPopover
                      description={config.sectionDescription}
                    />
                  )}
                </span>
              </h2>
            )}
            <div className={getGridClass(config.gridColumn)}>
              {numbering && (
                <span className="text-sm text-digg-brown-100">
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
              ? "bg-digg-green-10 text-digg-green-100"
              : "bg-digg-pink-10 text-digg-error-text"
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
