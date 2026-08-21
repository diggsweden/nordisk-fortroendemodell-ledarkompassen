"use client";

import { useTranslations } from "next-intl";
import { hasSeenAssistantIntro } from "@/lib/chat/intro-session";
import { cn } from "@/lib/utils";
import {
  CHAT_DRAWER_GEOMETRY,
  CHAT_HEADER_CLASSES,
} from "./chat-shell-classes";

/**
 * Skeleton placeholder for ChatDrawer while loading.
 * Matches the drawer's size, position, and structure.
 *
 * Self-translates its title so it can be used as `next/dynamic`'s `loading`
 * fallback, which cannot receive runtime props. The `chat` namespace is global
 * (no form overrides it), so this is 1:1 with the drawer's title.
 *
 * On a first session visit the intro card will replace this, so we skip the
 * docked-drawer skeleton to avoid a flash of the side panel.
 */
export function ChatDrawerSkeleton() {
  const t = useTranslations("chat");
  const title = t("title");

  if (!hasSeenAssistantIntro()) {
    return null;
  }

  return (
    <aside
      aria-label={title}
      aria-busy="true"
      data-open="true"
      className={cn(
        "bg-chat-background fixed z-50 flex flex-col border border-brown-200 shadow-xl",
        CHAT_DRAWER_GEOMETRY,
      )}
    >
      {/* Header */}
      <header className={CHAT_HEADER_CLASSES}>
        <h2 className="text-base font-semibold">{title}</h2>
        <div className="flex shrink-0 items-center gap-1">
          {/* Expand toggle placeholder — sheet only, as in the drawer. */}
          <div className="size-8 animate-pulse rounded-md bg-white/20 lg:hidden" />
          <div className="size-8 animate-pulse rounded-md bg-white/20" />
        </div>
      </header>

      {/* Skeleton content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Messages area */}
        <div className="flex flex-1 flex-col items-center gap-4 px-4 pt-8">
          <div className="bg-digg-pink-10 size-20 animate-pulse rounded-full" />
          <div className="flex w-full max-w-xs flex-col gap-2">
            <div className="bg-brown-200 mx-auto h-5 w-2/3 animate-pulse rounded" />
            <div className="bg-brown-200 h-4 w-full animate-pulse rounded" />
            <div className="bg-brown-200 h-4 w-5/6 animate-pulse rounded" />
          </div>
        </div>

        {/* Input area - matches PromptInput structure */}
        <div className="shrink-0 border-t border-brown-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:pt-4 lg:pb-4">
          <div className="bg-white min-h-24 animate-pulse rounded-xl border border-digg-pink-50 lg:min-h-32" />
          <div className="mt-2 h-4 animate-pulse rounded bg-brown-200 lg:mt-3" />
          <div className="mt-1 h-3 animate-pulse rounded bg-brown-200" />
        </div>
      </div>
    </aside>
  );
}
