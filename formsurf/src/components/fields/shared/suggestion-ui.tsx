"use client";

/**
 * SuggestionUI - Displays AI edit suggestions with accept/reject buttons.
 *
 * Provides accessible controls for users to accept or reject AI-suggested
 * values for form fields.
 */

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef } from "react";

import type { EditSuggestion, FieldValue } from "@/hooks/types";
import { useOptionalSuggestionReview } from "@/hooks/use-suggestion-review";
import type {
  ResolvedFieldConfig,
  ResolvedSelectOption,
} from "@/lib/schemas/types";

type SuggestionUIProps = {
  /** ID for aria-describedby linking */
  id: string;
  /** Field ID for suggestion review focus targeting */
  fieldId?: string;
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
 * Features:
 * - Displays the suggested value and reasoning
 * - Accept/reject buttons with keyboard shortcuts (Enter/Escape)
 * - aria-live for screen reader announcements
 * - Focus management to accept button
 */
export function SuggestionUI({
  id,
  fieldId,
  suggestion,
  config,
  onAccept,
  onReject,
}: SuggestionUIProps) {
  const t = useTranslations("suggestion");
  const tCommon = useTranslations("common");
  const acceptButtonRef = useRef<HTMLButtonElement>(null);
  const reviewContext = useOptionalSuggestionReview();

  const optionLabels = useMemo(
    () => ("options" in config ? buildOptionLabelMap(config.options) : null),
    [config],
  );

  // Focus accept button when suggestion appears — but only when
  // the review provider is NOT managing focus (single-suggestion case
  // or suggestions appearing before review mode activates).
  useEffect(() => {
    if (!reviewContext?.isReviewActive) {
      acceptButtonRef.current?.focus();
    }
  }, [reviewContext?.isReviewActive]);

  // Handle keyboard shortcuts (Enter to accept, Escape to reject).
  // This works both standalone and during review mode since the review
  // provider focuses the container, making contains(activeElement) true.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle if this suggestion UI is focused
      const activeElement = document.activeElement;
      const container = document.getElementById(id);
      if (!container?.contains(activeElement)) return;

      if (e.key === "Enter" && onAccept) {
        e.preventDefault();
        onAccept();
      } else if (e.key === "Escape" && onReject) {
        e.preventDefault();
        onReject();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [id, onAccept, onReject]);

  const suggestedDisplay = formatValue(
    suggestion.suggestedValue,
    tCommon("yes"),
    tCommon("no"),
    optionLabels,
  );

  // Build an aria-label for when the container is focused during review mode
  const reviewAriaLabel = t("reviewAriaLabel", {
    field: config.label,
    value: suggestedDisplay,
  });

  return (
    <section
      id={id}
      data-suggestion-field={fieldId}
      // tabIndex -1 allows programmatic focus from the review provider
      // without adding this to the normal tab order
      tabIndex={-1}
      aria-label={reviewAriaLabel}
      aria-live="polite"
      className="rounded-md border border-brown-200 bg-digg-highlight/50 p-3 focus:outline-none focus:ring-2 focus:ring-digg-green focus:ring-offset-2"
    >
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

        <div className="flex gap-2 flex-wrap">
          <button
            ref={acceptButtonRef}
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
