"use client";

/**
 * First-visit introduction content rendered inside the chat shell.
 *
 * The shell (ChatDrawer) owns positioning, focus trap, and the morph
 * into the side drawer — this file is only the card body.
 */

import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { AssistantIcon } from "./assistant-icon";

export const ASSISTANT_INTRO_TITLE_ID = "assistant-intro-title";
export const ASSISTANT_INTRO_DESC_ID = "assistant-intro-desc";

const CAPABILITY_KEYS = ["explain", "suggest", "fill", "search"] as const;

type AssistantIntroProps = {
  onAccept: () => void;
  onDismiss: () => void;
};

export function AssistantIntro({ onAccept, onDismiss }: AssistantIntroProps) {
  const t = useTranslations("chat.intro");

  return (
    <div
      className="relative flex flex-col items-center px-6 py-8 text-center"
      data-testid="assistant-intro"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onDismiss}
        className="absolute top-3 right-3 size-8 text-digg-brown-100 hover:text-brown-800"
        aria-label={t("closeLabel")}
        data-testid="assistant-intro-close"
      >
        <XIcon className="size-4" />
      </Button>
      <AssistantIcon className="mb-6 text-digg-pink-50" />
      <h2
        id={ASSISTANT_INTRO_TITLE_ID}
        className="text-xl font-semibold text-brown-900"
      >
        {t("title")}
      </h2>
      <div id={ASSISTANT_INTRO_DESC_ID} className="mt-3 max-w-sm">
        <p className="text-sm leading-relaxed text-digg-brown-100">
          {t("body")}
        </p>
        <p className="mt-5 text-sm font-medium text-brown-800">
          {t("capabilitiesLabel")}
        </p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-left text-sm leading-relaxed text-digg-brown-100">
          {CAPABILITY_KEYS.map((key) => (
            <li key={key}>{t(`capabilities.${key}`)}</li>
          ))}
        </ul>
      </div>
      <Button
        type="button"
        size="lg"
        className="mt-8 min-w-40"
        onClick={onAccept}
        data-testid="assistant-intro-accept"
      >
        {t("accept")}
      </Button>
    </div>
  );
}
