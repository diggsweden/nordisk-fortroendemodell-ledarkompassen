"use client";

/**
 * ThinkingMessage - Animated indicator shown while AI is processing.
 */

import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";

export function ThinkingMessage() {
  const t = useTranslations("chat.reasoning");
  return (
    <div
      className="group/message w-full animate-in fade-in duration-300"
      data-role="assistant"
      data-testid="message-assistant-loading"
    >
      <div className="flex items-start justify-start gap-2 md:gap-3">
        {/* Avatar with pulse animation */}
        <div className="-mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-background ring-1 ring-border">
          <div className="animate-pulse">
            <Sparkles size={14} />
          </div>
        </div>

        {/* Thinking text with bouncing dots */}
        <div className="flex w-full flex-col gap-2 md:gap-4">
          <div className="flex items-center gap-1 p-0 text-muted-foreground text-sm">
            <span className="animate-pulse">{t("thinking")}</span>
            {/* The dots are decoration; the label beside them is the text
                alternative a screen reader gets. */}
            <span aria-hidden="true" className="inline-flex">
              <span className="animate-bounce [animation-delay:0ms]">.</span>
              <span className="animate-bounce [animation-delay:150ms]">.</span>
              <span className="animate-bounce [animation-delay:300ms]">.</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
