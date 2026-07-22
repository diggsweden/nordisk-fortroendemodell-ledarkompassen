"use client";

/**
 * ChatDrawer - Slide-in chat drawer with toggle button.
 *
 * Plain fixed-position element (no portal/Radix overhead).
 * Opens by default. Non-modal so users can interact with the form simultaneously.
 * FAB appears when drawer is closed to re-open it.
 * On mobile: slides up from bottom. On desktop: slides in from right.
 *
 * Open state lives in ChatProvider so field info buttons can open the drawer.
 */

import { MessageSquareIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { useFormChat } from "./chat-provider";
import ChatWidget from "./chat-widget";

/** Chat drawer width constant for layout calculations */
export const CHAT_DRAWER_WIDTH = 400;

type ChatDrawerProps = {
  /** Title displayed in the drawer header */
  title: string;
  /** Accessible label for the close button */
  closeLabel?: string;
  /** Accessible description for screen readers */
  description?: string;
};

const chatDrawerClasses = [
  "bg-chat-background fixed z-50 flex flex-col border border-brown-200 shadow-xl",
  "inset-x-0 bottom-0 h-[50vh] max-h-[80vh] rounded-t-2xl border-t",
  "lg:top-[10dvh] lg:right-0 lg:left-auto lg:h-[80dvh] lg:max-h-[80dvh] lg:w-(--chat-drawer-width) lg:rounded-none lg:rounded-l-2xl lg:border-t-0 lg:border-r-0 lg:border-l",
  "motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-in-out",
  "data-[open=true]:translate-y-0 data-[open=true]:lg:translate-x-0 data-[open=false]:translate-y-full data-[open=false]:lg:translate-y-0 data-[open=false]:lg:translate-x-full",
].join(" ");

export function ChatDrawer({
  title,
  description = "AI assistant to help you fill out the form",
  closeLabel = "Close chat",
}: ChatDrawerProps) {
  const t = useTranslations("chat");
  const { isDrawerOpen, openDrawer, closeDrawer } = useFormChat();
  const fabRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const textarea = document.querySelector(
      '[data-slot="input-group-control"]',
    );
    if (textarea instanceof HTMLTextAreaElement) {
      textareaRef.current = textarea;
    }
  }, []);

  useEffect(() => {
    if (isDrawerOpen) {
      textareaRef.current?.focus();
    } else {
      fabRef.current?.focus();
    }
  }, [isDrawerOpen]);

  const close = () => {
    closeDrawer();
    // Return focus to FAB after transition
    setTimeout(() => {
      fabRef.current?.focus();
    }, 300);
  };

  return (
    <>
      {/* Floating Action Button */}
      <Button
        ref={fabRef}
        onClick={openDrawer}
        data-open={isDrawerOpen}
        data-testid="chat-fab"
        size="icon"
        className="fixed bottom-6 right-6 z-40 size-14 rounded-full bg-digg-green-100 text-white shadow-lg transition-opacity duration-200 hover:bg-digg-green-hover motion-reduce:transition-none data-[open=true]:pointer-events-none data-[open=true]:opacity-0"
        aria-label={t("fabAriaLabel")}
        aria-expanded={isDrawerOpen}
        aria-controls="chat-drawer"
        tabIndex={isDrawerOpen ? -1 : 0}
      >
        <MessageSquareIcon className="size-6" />
      </Button>

      {/* Chat Drawer - plain fixed element, no portal */}
      <aside
        id="chat-drawer"
        aria-label={title}
        aria-hidden={!isDrawerOpen}
        data-open={isDrawerOpen}
        className={chatDrawerClasses}
        inert={!isDrawerOpen || undefined}
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between rounded-t-2xl bg-digg-green-100 px-4 py-3.5 text-white lg:rounded-none lg:rounded-tl-2xl">
          <h2 className="text-base font-semibold">{title}</h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={close}
            className="size-8 text-white hover:bg-white/10 hover:text-white"
            aria-label={closeLabel}
          >
            <XIcon className="size-4" />
          </Button>
          <p className="sr-only">{description}</p>
        </header>

        {/* Chat content */}
        <div className="flex-1 overflow-hidden">
          <ChatWidget />
        </div>
      </aside>
    </>
  );
}
