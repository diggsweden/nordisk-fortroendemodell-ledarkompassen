"use client";

/**
 * WizardNav - horizontal stepper indicator and prev/next controls
 * for multi-page forms.
 *
 * Stepper badges:
 * - error: any RHF error on a field of that page (appears after a
 *   validation attempt — Next click or final submit). Shown as a corner
 *   glyph (non-color cue, WCAG 1.4.1).
 * - suggestion: any pending AI suggestion on a field of that page,
 *   shown as a corner dot. When a page has both, the error glyph wins
 *   the corner (more urgent); suggestion info stays in the sr-only text.
 */

import { CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useFormState } from "react-hook-form";

import { useOptionalSuggestionReview } from "@/hooks/use-suggestion-review";
import { useWizard } from "@/hooks/use-wizard";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

type WizardStepProps = {
  label: string;
  isCurrent: boolean;
  hasErrors: boolean;
  hasSuggestions: boolean;
  onSelect: () => void;
  statusText: string;
};

function WizardStep({
  label,
  isCurrent,
  hasErrors,
  hasSuggestions,
  onSelect,
  statusText,
}: WizardStepProps) {
  return (
    <li className="flex min-w-0 flex-1 flex-col items-center">
      <button
        type="button"
        onClick={onSelect}
        aria-current={isCurrent ? "step" : undefined}
        title={label}
        className="group relative flex cursor-pointer flex-col items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <span className="relative">
          <span
            aria-hidden="true"
            className={cn(
              "relative z-10 flex size-6 items-center justify-center rounded-full border bg-form-background transition-colors",
              isCurrent ? "border-digg-black-100" : "border-brown-400",
              hasErrors && "border-digg-error",
            )}
          >
            {isCurrent && (
              <span className="size-2.5 rounded-full bg-digg-black-100" />
            )}
          </span>

          {hasErrors ? (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 z-20 flex items-center justify-center rounded-full bg-form-background"
            >
              <CircleAlert className="size-3.5 text-digg-error" />
            </span>
          ) : (
            hasSuggestions && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 z-20 size-3 rounded-full bg-digg-green-100 ring-2 ring-form-background"
              />
            )
          )}
        </span>

        <span
          className={cn(
            "mt-2.5 max-w-full px-0.5 text-center text-sm leading-tight",
            isCurrent
              ? "font-semibold text-digg-black-100"
              : "font-normal text-digg-brown-50",
          )}
        >
          {label}
        </span>

        <span className="sr-only">{statusText}</span>
      </button>
    </li>
  );
}

export function WizardPageIndicator() {
  const t = useTranslations("wizard");
  const tForms = useTranslations("forms");
  const { pages, currentPage, goToPage } = useWizard();
  const { errors } = useFormState();
  const review = useOptionalSuggestionReview();
  const pendingFieldIds = review?.pendingFieldIds ?? [];

  if (pages.length === 0) {
    return null;
  }

  const stepInset = `calc(100% / ${pages.length * 2})`;

  return (
    <nav aria-label={t("navLabel")} className="mb-8 overflow-x-auto">
      <div className="relative min-w-2xl">
        <div
          aria-hidden="true"
          className="absolute top-3 h-px bg-brown-400"
          style={{ left: stepInset, right: stepInset }}
        />

        <ol className="relative flex justify-between gap-1">
          {pages.map((page) => {
            const isIntroStep = page.numberedIndex === null;
            const isCurrent = page.page === currentPage;
            const hasErrors = page.fieldIds.some((id) => id in errors);
            const hasSuggestions = page.fieldIds.some((id) =>
              pendingFieldIds.includes(id),
            );
            const label = isIntroStep
              ? t("aboutStep")
              : tForms("numbering.principle", {
                  index: page.numberedIndex as number,
                });

            return (
              <WizardStep
                key={page.page}
                label={label}
                isCurrent={isCurrent}
                hasErrors={hasErrors}
                hasSuggestions={hasSuggestions}
                onSelect={() => void goToPage(page.page)}
                statusText={[
                  t("pageStatus", {
                    title: page.title,
                    index: page.page,
                    total: pages.length,
                  }),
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
      ? t("nextPrinciple", { index: nextPage.numberedIndex })
      : t("next");

  return (
    <div className="flex items-center justify-between gap-4 pt-4 md:col-span-2">
      <Button
        type="button"
        variant="outline"
        onClick={() => void previous()}
        disabled={isFirst}
      >
        {t("previous")}
      </Button>
      {isLast ? (
        submitButton
      ) : (
        <Button type="button" onClick={() => void next()}>
          {nextLabel}
        </Button>
      )}
    </div>
  );
}
