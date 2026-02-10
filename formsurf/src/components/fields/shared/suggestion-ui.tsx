"use client";

/**
 * SuggestionUI - Displays AI edit suggestions with accept/reject buttons.
 *
 * Pure display component with click handlers. All focus management and
 * keyboard navigation is handled by the SuggestionReviewProvider.
 */

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { EditSuggestion, FieldValue } from "@/hooks/types";
import { useOptionalSuggestionReview } from "@/hooks/use-suggestion-review";
import type {
  ResolvedFieldConfig,
  ResolvedSelectOption,
} from "@/lib/schemas/types";

type SuggestionUIProps = {
  /** ID for aria-describedby linking */
  id: string;
  /** The current suggestion */
  suggestion: EditSuggestion;
  /** Field config for resolving option labels */
  config: ResolvedFieldConfig;
  /** Callback when user accepts the suggestion */
  onAccept?: () => void;
  /** Callback when user rejects the suggestion */
  onReject?: () => void;
};

function buildOptionLabelMap(
  options: ResolvedSelectOption[] | undefined,
): Map<string, string> | null {
  if (!options || options.length === 0) return null;
  return new Map(options.map((option) => [option.value, option.label]));
}

function formatOptionValue(
  value: string,
  optionLabels: Map<string, string> | null,
): string {
  if (!optionLabels) return value;
  return optionLabels.get(value) ?? value;
}

/**
 * Format a field value for display.
 */
function formatValue(
  value: FieldValue,
  booleanYes: string,
  booleanNo: string,
  optionLabels: Map<string, string> | null,
): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => formatOptionValue(item, optionLabels))
      .join(", ");
  }
  if (typeof value === "boolean") {
    return value ? booleanYes : booleanNo;
  }
  if (typeof value === "string") {
    return formatOptionValue(value, optionLabels);
  }
  return String(value);
}

/**
 * Renders an AI suggestion with accept/reject controls.
 *
 * Pure display component -- no focus or keyboard management.
 * The SuggestionReviewProvider handles all focus, Tab navigation,
 * and Enter/Escape keyboard shortcuts.
 */
export function SuggestionUI({
  id,
  suggestion,
  config,
  onAccept,
  onReject,
}: SuggestionUIProps) {
  const t = useTranslations("suggestion");
  const tCommon = useTranslations("common");
  const review = useOptionalSuggestionReview();

  const optionLabels = useMemo(
    () => ("options" in config ? buildOptionLabelMap(config.options) : null),
    [config],
  );

  const suggestedDisplay = formatValue(
    suggestion.suggestedValue,
    tCommon("yes"),
    tCommon("no"),
    optionLabels,
  );

  const hintId = `${id}-hint`;
  const isReviewing = review?.isReviewActive ?? false;

  return (
    <section
      id={id}
      data-suggestion
      // tabIndex -1 allows programmatic focus from the review provider
      // without adding this to the normal tab order
      tabIndex={-1}
      aria-describedby={hintId}
      aria-live="polite"
      className="rounded-md border border-brown-200 bg-digg-highlight/50 p-3 focus:outline-none focus:ring-2 focus:ring-digg-green focus:ring-offset-2"
    >
      {/* Keyboard hint read as description when section is focused during review */}
      <span id={hintId} className="sr-only">
        {t("reviewAriaLabel")}
      </span>
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-2">
          <svg
            className="mt-0.5 h-4 w-4 shrink-0 text-brown-600"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z"
            />
          </svg>
          <div className="flex-1 space-y-1">
            <p className="text-sm font-medium text-brown-800 pb-2 break-all">
              {t("aiSuggests")}{" "}
              <span className="font-semibold">{suggestedDisplay}</span>
            </p>
            {suggestion.reasoning && (
              <p className="text-sm text-brown-700 pb-1">
                {suggestion.reasoning}
              </p>
            )}
          </div>
        </div>

        {/* Hide buttons from a11y tree during review mode -- Enter/Escape
            are handled by the keyboard handler at the section level */}
        <div
          className="flex gap-2 flex-wrap"
          aria-hidden={isReviewing || undefined}
        >
          <button
            type="button"
            onClick={onAccept}
            className="flex-1 rounded-md bg-digg-green px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-digg-green/90 focus:outline-none focus:ring-2 focus:ring-digg-green focus:ring-offset-2"
            aria-label={t("acceptAriaLabel")}
          >
            {t("accept")}
            <span className="ml-1 text-white" aria-hidden="true">
              ↵
            </span>
          </button>
          <button
            type="button"
            onClick={onReject}
            className="flex-1 rounded-md border border-brown-300 bg-white px-3 py-1.5 text-xs font-medium text-brown-700 transition-colors hover:bg-brown-100 focus:outline-none focus:ring-2 focus:ring-brown-500 focus:ring-offset-2"
            aria-label={t("rejectAriaLabel")}
          >
            {t("reject")}
            <span className="ml-1 text-brown-800" aria-hidden="true">
              Esc
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
