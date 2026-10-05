"use client";

/**
 * ChatDrawer - Slide-in chat drawer with toggle button.
 *
 * Plain fixed-position element (no portal/Radix overhead).
 * On a first visit in the session the same shell is a centered intro card
 * that morphs into the side drawer on accept (or after a short delay).
 * Opens by default after the intro has been seen. Non-modal so users can
 * interact with the form simultaneously once the drawer is docked.
 * FAB appears when the drawer is closed to re-open it.
 * On mobile: slides up from bottom. On desktop: slides in from right.
 *
 * Open state lives in ChatProvider so field info buttons can open the drawer.
 */

import { MessageSquareIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  addTransitionType,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  ViewTransition,
} from "react";
import { Button } from "@/components/ui/button";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import {
  ASSISTANT_INTRO_DESC_ID,
  ASSISTANT_INTRO_TITLE_ID,
  AssistantIntro,
} from "./assistant-intro";
import { ChatDrawerHeading } from "./chat-drawer-heading";
import { useFormChat } from "./chat-provider";
import {
  CHAT_DRAWER_GEOMETRY,
  CHAT_HEADER_CLASSES,
} from "./chat-shell-classes";
import ChatWidget from "./chat-widget";

/** Chat drawer width constant for layout calculations */
export const CHAT_DRAWER_WIDTH = 400;

/** Auto-accept delay for the first-visit intro (cancelled on interaction). */
export const INTRO_AUTO_ACCEPT_MS = 3000;

/** Transition type for accepting the intro: the one update that morphs the shell. */
const INTRO_TRANSITION = "assistant-intro";

type ChatDrawerProps = {
  /** Title displayed in the drawer header */
  title: string;
  /** Accessible label for the close button */
  closeLabel?: string;
  /** Accessible description for screen readers */
  description?: string;
};

const chatShellBaseClasses =
  "bg-chat-background fixed z-50 flex flex-col border border-brown-200 shadow-xl";

const introShellClasses = [
  chatShellBaseClasses,
  "top-1/2 left-1/2 h-auto max-h-[min(90dvh,42rem)] w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-2xl",
].join(" ");

const drawerShellClasses = [
  chatShellBaseClasses,
  CHAT_DRAWER_GEOMETRY,
  "overflow-hidden",
  "motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-in-out",
  "data-[open=true]:translate-y-0 data-[open=true]:lg:translate-x-0 data-[open=false]:translate-y-full data-[open=false]:lg:translate-y-0 data-[open=false]:lg:translate-x-full",
].join(" ");

export function ChatDrawer({
  title,
  description = "AI assistant to help you fill out the form",
  closeLabel = "Close chat",
}: ChatDrawerProps) {
  const t = useTranslations("chat");
  const {
    isDrawerOpen,
    isIntroOpen,
    openDrawer,
    closeDrawer,
    acceptIntro,
    dismissIntro,
  } = useFormChat();
  const fabRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const shellRef = useRef<HTMLElement>(null);

  const isShellVisible = isIntroOpen || isDrawerOpen;

  // Tagged so only this update morphs the shell (see the ViewTransition below):
  // navigations are transitions too, and a locale switch remounts the shell,
  // which would otherwise animate as a shared-element transition.
  const handleAcceptIntro = useCallback(() => {
    startTransition(() => {
      addTransitionType(INTRO_TRANSITION);
      acceptIntro();
    });
  }, [acceptIntro]);

  useFocusTrap(shellRef, isIntroOpen, dismissIntro);

  useEffect(() => {
    if (isIntroOpen) return;
    const textarea = shellRef.current?.querySelector(
      '[data-slot="input-group-control"]',
    );
    if (textarea instanceof HTMLTextAreaElement) {
      textareaRef.current = textarea;
    }
    if (!isDrawerOpen) {
      fabRef.current?.focus();
      return;
    }
    // Focusing the composer opens the software keyboard, which on a phone means
    // the panel is half keyboard before the user has decided to type. Announce
    // the panel instead and let the tap that starts a message raise it.
    if (window.matchMedia("(pointer: coarse)").matches) {
      shellRef.current?.focus();
    } else {
      textareaRef.current?.focus();
    }
  }, [isDrawerOpen, isIntroOpen]);

  // Inert the form surface and site header while the intro is modal.
  useEffect(() => {
    if (!isIntroOpen) return;
    const inerted: HTMLElement[] = [];
    const header = document.querySelector<HTMLElement>("body > header");
    if (header) inerted.push(header);
    const parent = shellRef.current?.parentElement;
    if (parent) {
      for (const child of parent.children) {
        if (child instanceof HTMLElement && child !== shellRef.current) {
          inerted.push(child);
        }
      }
    }
    for (const element of inerted) element.inert = true;
    return () => {
      for (const element of inerted) element.inert = false;
    };
  }, [isIntroOpen]);

  // Auto-accept after a short delay unless the user interacts or prefers
  // reduced motion (WCAG 2.2.1 — a 3s limit must be cancellable).
  useEffect(() => {
    if (!isIntroOpen) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const timeoutId = window.setTimeout(
      handleAcceptIntro,
      INTRO_AUTO_ACCEPT_MS,
    );
    const cancel = () => window.clearTimeout(timeoutId);
    const shell = shellRef.current;

    window.addEventListener("keydown", cancel, { once: true });
    shell?.addEventListener("pointerdown", cancel, { once: true });
    shell?.addEventListener("mouseenter", cancel, { once: true });

    return () => {
      cancel();
      window.removeEventListener("keydown", cancel);
      shell?.removeEventListener("pointerdown", cancel);
      shell?.removeEventListener("mouseenter", cancel);
    };
  }, [isIntroOpen, handleAcceptIntro]);

  const close = () => {
    closeDrawer();
    setTimeout(() => {
      fabRef.current?.focus();
    }, 300);
  };

  return (
    <>
      {isIntroOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 motion-safe:animate-in motion-safe:fade-in-0"
          onClick={dismissIntro}
          aria-hidden="true"
          data-testid="assistant-intro-backdrop"
        />
      )}

      {/* Floating Action Button */}
      <Button
        ref={fabRef}
        onClick={openDrawer}
        data-open={isShellVisible}
        data-testid="chat-fab"
        size="icon"
        className="fixed bottom-6 right-6 z-40 size-14 rounded-full bg-digg-green-100 text-white shadow-lg transition-opacity duration-200 hover:bg-digg-green-hover motion-reduce:transition-none data-[open=true]:pointer-events-none data-[open=true]:opacity-0"
        aria-label={t("fabAriaLabel")}
        aria-expanded={isDrawerOpen}
        aria-controls="chat-drawer"
        tabIndex={isShellVisible ? -1 : 0}
      >
        <MessageSquareIcon className="size-6" />
      </Button>

      {/* Chat shell — intro card and side drawer are the same element, so
          accepting the intro morphs one into the other. */}
      <ViewTransition
        name="ai-assistant-shell"
        default="none"
        update={{ [INTRO_TRANSITION]: "auto", default: "none" }}
      >
        <aside
          ref={shellRef}
          id="chat-drawer"
          tabIndex={-1}
          aria-labelledby={isIntroOpen ? ASSISTANT_INTRO_TITLE_ID : undefined}
          aria-describedby={isIntroOpen ? ASSISTANT_INTRO_DESC_ID : undefined}
          aria-label={isIntroOpen ? undefined : title}
          aria-hidden={!isShellVisible}
          data-open={isDrawerOpen && !isIntroOpen}
          data-phase={isIntroOpen ? "intro" : "drawer"}
          className={isIntroOpen ? introShellClasses : drawerShellClasses}
          inert={!isShellVisible || undefined}
          {...(isIntroOpen
            ? { role: "dialog" as const, "aria-modal": true as const }
            : {})}
        >
          {isIntroOpen ? (
            <AssistantIntro
              onAccept={handleAcceptIntro}
              onDismiss={dismissIntro}
            />
          ) : (
            <>
              <header className={CHAT_HEADER_CLASSES}>
                <ChatDrawerHeading title={title} />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={close}
                  // A light ring, not the default --ring: this button sits on
                  // the dark --digg-green-100 header, where --digg-brown-100
                  // measures 1.03 and disappears. White measures 6.01 there.
                  className="size-8 shrink-0 text-white hover:bg-white/10 hover:text-white focus-visible:ring-digg-white"
                  aria-label={closeLabel}
                  data-testid="chat-close"
                >
                  <XIcon className="size-4" />
                </Button>
                <p className="sr-only">{description}</p>
              </header>

              <div className="flex-1 overflow-hidden">
                <ChatWidget />
              </div>
            </>
          )}
        </aside>
      </ViewTransition>
    </>
  );
}
