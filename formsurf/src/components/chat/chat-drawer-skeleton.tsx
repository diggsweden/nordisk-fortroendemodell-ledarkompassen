"use client";

import { useTranslations } from "next-intl";
import { hasSeenAssistantIntro } from "@/lib/chat/intro-session";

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
      className="bg-chat-background fixed z-50 flex flex-col border border-brown-200 shadow-xl inset-x-0 bottom-0 h-[50vh] max-h-[80vh] rounded-t-2xl border-t lg:top-[10dvh] lg:right-0 lg:left-auto lg:h-[80dvh] lg:max-h-[80dvh] lg:w-(--chat-drawer-width) lg:rounded-none lg:rounded-l-2xl lg:border-t-0 lg:border-r-0 lg:border-l"
    >
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between rounded-t-2xl bg-digg-green-100 px-4 py-3.5 text-white lg:rounded-none lg:rounded-tl-2xl">
        <h2 className="text-base font-semibold">{title}</h2>
        <div className="size-8 animate-pulse rounded-md bg-white/20" />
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
        <div className="shrink-0 border-t border-brown-200 px-4 pt-4 pb-4">
          <div className="bg-white min-h-32 animate-pulse rounded-xl border border-digg-pink-50" />
          <div className="mt-3 h-4 animate-pulse rounded bg-brown-200" />
          <div className="mt-1 h-3 animate-pulse rounded bg-brown-200" />
        </div>
      </div>
    </aside>
  );
}
