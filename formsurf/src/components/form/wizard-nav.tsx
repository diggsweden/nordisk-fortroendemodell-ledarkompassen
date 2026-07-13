"use client";

/**
 * WizardNav - page indicator (breadcrumb-style) and prev/next controls
 * for multi-page forms.
 *
 * Badges:
 * - error: any RHF error on a field of that page (appears after a
 *   validation attempt — Next click or final submit). Shown as a corner
 *   glyph (non-color cue, WCAG 1.4.1) plus an error fill (non-current
 *   pages) or ring (current page, which keeps its filled treatment).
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

export function WizardPageIndicator() {
  const t = useTranslations("wizard");
  const { pages, currentPage, goToPage } = useWizard();
  const { errors } = useFormState();
  const review = useOptionalSuggestionReview();
  const pendingFieldIds = review?.pendingFieldIds ?? [];

  return (
    <nav aria-label={t("navLabel")} className="mb-6">
      <ol className="flex flex-wrap items-center gap-2">
        {pages.map((page) => {
          const isCurrent = page.page === currentPage;
          const hasErrors = page.fieldIds.some((id) => id in errors);
          const hasSuggestions = page.fieldIds.some((id) =>
            pendingFieldIds.includes(id),
          );

          return (
            <li key={page.page}>
              <button
                type="button"
                onClick={() => void goToPage(page.page)}
                aria-current={isCurrent ? "step" : undefined}
                title={page.title}
                className={cn(
                  "relative flex size-9 items-center justify-center rounded-full border text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isCurrent
                    ? "border-brown-800 bg-brown-800 text-white"
                    : "border-brown-400 bg-white text-brown-800 hover:border-brown-800",
                  hasErrors &&
                    (isCurrent
                      ? "ring-2 ring-digg-error ring-offset-1"
                      : "border-digg-error bg-digg-pink-10 text-digg-error"),
                )}
              >
                {page.page}
                {hasErrors ? (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 flex items-center justify-center rounded-full bg-white"
                  >
                    <CircleAlert className="size-3.5 text-digg-error" />
                  </span>
                ) : (
                  hasSuggestions && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -right-1 size-3 rounded-full bg-digg-green-100 ring-2 ring-white"
                    />
                  )
                )}
                <span className="sr-only">
                  {t("pageStatus", {
                    title: page.title,
                    index: page.page,
                    total: pages.length,
                  })}
                  {hasErrors ? `, ${t("hasErrors")}` : ""}
                  {hasSuggestions ? `, ${t("hasSuggestions")}` : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-sm text-digg-brown-50">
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
          {t("next")}
        </Button>
      )}
    </div>
  );
}
