"use client";

/**
 * SuggestionReviewCTA - Text-only call-to-action bar shown when
 * there are pending AI suggestions to review.
 *
 * Rendered as a standalone element between the chat message list
 * and the input area. Shows the pending count and a keyboard hint.
 * Disappears when all suggestions are resolved.
 */

import { SparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { useOptionalSuggestionReview } from "@/hooks/use-suggestion-review";

export function SuggestionReviewCTA() {
  const review = useOptionalSuggestionReview();
  const t = useTranslations("suggestion");

  if (!review || review.pendingCount === 0) {
    return null;
  }

  return (
    <output className="flex shrink-0 items-center gap-2 px-4 py-2 text-xs text-muted-foreground">
      <SparklesIcon className="size-3.5 shrink-0" aria-hidden />
      <p>
        <span className="font-medium">
          {t("pendingSummary", { count: review.pendingCount })}
        </span>
        <span className="mx-1.5" aria-hidden>
          &middot;
        </span>
        <span>{t("tabToReview")}</span>
      </p>
    </output>
  );
}
