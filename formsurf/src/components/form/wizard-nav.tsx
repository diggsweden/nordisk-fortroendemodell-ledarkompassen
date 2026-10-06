"use client";

/**
 * WizardNav - horizontal stepper indicator and prev/next controls
 * for multi-page forms.
 *
 * Steps past the highest page reached are shown but are not controls (plain
 * text, dashed ring): a page is opened by advancing onto it.
 *
 * Stepper badges:
 * - error: any RHF error on a field of that page (appears after a
 *   validation attempt — Next click or final submit). The step ring
 *   uses the error color; details stay in the sr-only status text.
 * - suggestion: any pending AI suggestion on a field of that page,
 *   shown as a corner dot.
 */

import { useTranslations } from "next-intl";
import { Fragment, useEffect, useRef } from "react";
import { useFormState } from "react-hook-form";

import { useOptionalSuggestionReview } from "@/hooks/use-suggestion-review";
import { useWizard } from "@/hooks/use-wizard";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { getStepLabel } from "./wizard-step-label";

type WizardStepProps = {
  label: string;
  isCurrent: boolean;
  /** Whether the page has been reached; unreached steps cannot be opened */
  isReachable: boolean;
  hasErrors: boolean;
  hasSuggestions: boolean;
  onSelect: () => void;
  statusText: string;
  /** 1-based page number, the scroll-into-view lookup key */
  page: number;
};

function WizardStep({
  label,
  isCurrent,
  isReachable,
  hasErrors,
  hasSuggestions,
  onSelect,
  statusText,
  page,
}: WizardStepProps) {
  // A step you can open is a control; a step you cannot is content. Neither
  // `disabled` nor `aria-disabled` fits an unreached step: both claim a
  // control that is temporarily unavailable, and nothing the user does on
  // this page makes it available — only advancing does. So it renders as
  // plain text (no tab stop, still in reading order with its sr-only
  // status), the way GOV.UK's task list prints "Cannot start yet" and the
  // USWDS step indicator prints upcoming steps.
  const body = (
    <>
      <span className="relative">
        <span
          aria-hidden="true"
          className={cn(
            "relative z-10 flex size-6 items-center justify-center rounded-full border bg-form-background transition-colors",
            isCurrent ? "border-digg-black-100" : "border-digg-brown-100",
            !isReachable && "border-dashed",
            // A second ring rather than only a different hue: the 1px
            // border colour on its own was the sole visual cue, which
            // reads as no cue at all and fails WCAG 1.4.1. Drawn with a
            // negative offset so it sits over the border instead of
            // outside it — see the nav's vertical padding, which is what
            // gives the 1px that still bleeds somewhere to land.
            hasErrors &&
              "border-digg-error-text outline-2 -outline-offset-1 outline-digg-error-text",
          )}
        >
          {isCurrent && (
            <span className="size-2.5 rounded-full bg-digg-black-100" />
          )}
        </span>

        {hasSuggestions && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 z-20 size-3 rounded-full bg-digg-green-100 ring-2 ring-form-background"
          />
        )}
      </span>

      <span
        className={cn(
          "mt-2.5 max-w-full px-0.5 text-center text-sm leading-tight",
          isCurrent
            ? "font-semibold text-digg-black-100"
            : "font-normal text-digg-brown-100",
        )}
      >
        {label}
      </span>

      <span className="sr-only">{statusText}</span>
    </>
  );

  const layout = "group relative flex flex-col items-center";

  return (
    <li className="flex min-w-0 flex-1 flex-col items-center">
      {isReachable ? (
        <button
          type="button"
          onClick={onSelect}
          data-step={page}
          aria-current={isCurrent ? "step" : undefined}
          title={label}
          className={cn(
            layout,
            "cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          )}
        >
          {body}
        </button>
      ) : (
        <span data-step={page} className={layout}>
          {body}
        </span>
      )}
    </li>
  );
}

export function WizardPageIndicator() {
  const t = useTranslations("wizard");
  const tForms = useTranslations("forms");
  const { pages, currentPage, maxReached, goToPage } = useWizard();
  const { errors } = useFormState();
  const review = useOptionalSuggestionReview();
  const pendingFieldIds = review?.pendingFieldIds ?? [];
  const scrollerRef = useRef<HTMLElement>(null);

  // Keep the active step in view: the stepper has a min-width, so it scrolls
  // horizontally on narrow viewports. `inline: "center"` leaves the centering
  // and clamping to the browser; `block: "nearest"` keeps it from scrolling
  // the page vertically (that is the page heading's focus() job). The step is
  // looked up by data-step, so no ref is threaded through WizardStep.
  useEffect(() => {
    scrollerRef.current
      ?.querySelector(`[data-step="${currentPage}"]`)
      ?.scrollIntoView({
        inline: "center",
        block: "nearest",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
  }, [currentPage]);

  if (pages.length === 0) {
    return null;
  }

  const stepInset = `calc(100% / ${pages.length * 2})`;

  return (
    <nav
      ref={scrollerRef}
      aria-label={t("navLabel")}
      // py-2: overflow-x-auto makes the computed overflow-y `auto` too (a
      // `visible` paired with a scrollable axis resolves to `auto`), so this
      // is a scroll container that clips vertically as well. The step badges
      // sit flush with its edge, so an error outline would be shaved off top
      // and bottom. Clipping happens at the PADDING box, so padding gives the
      // outline room inside the clip region.
      className="mb-8 overflow-x-auto py-2"
    >
      <div className="relative min-w-2xl">
        <div
          aria-hidden="true"
          className="absolute top-3 h-px bg-brown-400"
          style={{ left: stepInset, right: stepInset }}
        />

        <ol className="relative flex justify-between gap-1">
          {pages.map((page) => {
            const isCurrent = page.page === currentPage;
            const isReachable = page.page <= maxReached;
            const hasErrors = page.fieldIds.some((id) => id in errors);
            const hasSuggestions = page.fieldIds.some((id) =>
              pendingFieldIds.includes(id),
            );
            const label = getStepLabel(page, t, tForms);

            return (
              <WizardStep
                key={page.page}
                page={page.page}
                label={label}
                isCurrent={isCurrent}
                isReachable={isReachable}
                hasErrors={hasErrors}
                hasSuggestions={hasSuggestions}
                // Revisiting is free backward and gated forward; pages past
                // maxReached are not offered at all. See the navigation
                // rules in use-wizard.
                onSelect={() => void goToPage(page.page, { scroll: false })}
                statusText={[
                  t("pageStatus", {
                    title: page.title,
                    index: page.page,
                    total: pages.length,
                  }),
                  isReachable ? "" : t("notReached"),
                  hasErrors ? t("hasErrors") : "",
                  hasSuggestions ? t("hasSuggestions") : "",
                ]
                  .filter(Boolean)
                  .join(", ")}
              />
            );
          })}
        </ol>
      </div>

      <p className="sr-only">
        {t("pageOf", { index: currentPage, total: pages.length })}
      </p>
    </nav>
  );
}

type WizardControlsProps = {
  /** The form's submit button, rendered only on the last page */
  submitButton: React.ReactNode;
};

export function WizardControls({ submitButton }: WizardControlsProps) {
  const t = useTranslations("wizard");
  const { pages, currentPage, next, previous } = useWizard();
  const isFirst = currentPage === 1;
  const isLast = currentPage === pages.length;
  const nextPage = pages[currentPage];
  const nextLabel =
    nextPage?.numberedIndex != null
      ? t("nextStep", { index: nextPage.numberedIndex })
      : t("next");

  return (
    <div className="flex items-center justify-between gap-4 pt-4 md:col-span-2">
      <Button
        type="button"
        variant="outline"
        onClick={() => void previous()}
        data-testid="wizard-previous"
        disabled={isFirst}
      >
        {t("previous")}
      </Button>
      {/*
       * The keys are load-bearing. Both branches render a Button in the same
       * child slot, so without them React reuses the DOM node and merely
       * flips type="button" to type="submit" — leaving the button the user
       * just pressed sitting under the cursor as a submit button, where a key
       * repeat or a second click submits the form. Distinct keys remount.
       */}
      {isLast ? (
        <Fragment key="wizard-submit">{submitButton}</Fragment>
      ) : (
        <Button
          key="wizard-next"
          type="button"
          onClick={() => void next()}
          data-testid="wizard-next"
        >
          {nextLabel}
        </Button>
      )}
    </div>
  );
}
