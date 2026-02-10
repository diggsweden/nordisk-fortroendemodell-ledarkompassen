"use client";

/**
 * SuggestionReviewProvider - Coordinates focus flow across multiple AI edit suggestions.
 *
 * When the AI creates edit suggestions via editFields, this provider tracks which
 * fields have pending suggestions. When the user presses Tab from the chat textarea,
 * "review mode" activates: focus moves to the first pending suggestion, and
 * Tab/Shift+Tab cycle through them. Enter/Escape are handled by the existing
 * SuggestionUI keydown listener. When all suggestions are resolved (or the user
 * clicks away), review mode deactivates and focus returns to the chat textarea.
 *
 * Design principles:
 * - Focus-only management: this provider never calls accept/reject directly.
 *   SuggestionUI's existing Enter/Escape handling does that.
 * - Ref-based where possible to avoid re-renders across the form tree.
 * - useFieldState notifies this provider via addPending/removePending.
 */

import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

/** Selector for the chat textarea (used by ChatDrawer too) */
const CHAT_TEXTAREA_SELECTOR = '[data-slot="input-group-control"]';

/** Selector for suggestion containers by field ID */
function getSuggestionSelector(fieldId: string): string {
  return `[data-suggestion-field="${fieldId}"]`;
}

type SuggestionReviewContextValue = {
  /** Called by useFieldState when a suggestion becomes pending */
  addPending: (fieldId: string) => void;
  /** Called by useFieldState when a suggestion is resolved (confirmed/rejected) */
  removePending: (fieldId: string) => void;
  /** Whether review mode is currently active (for SuggestionUI conditional auto-focus) */
  isReviewActive: boolean;
  /** Number of pending suggestions (for UI indicators) */
  pendingCount: number;
  /** Activate review mode and focus the first suggestion */
  activateReview: () => void;
  /** Deactivate review mode and return focus to chat */
  deactivateReview: () => void;
};

const SuggestionReviewContext =
  createContext<SuggestionReviewContextValue | null>(null);

type SuggestionReviewProviderProps = {
  children: ReactNode;
};

/**
 * Focus a suggestion container by field ID.
 * Returns true if the element was found and focused.
 */
function focusSuggestion(fieldId: string): boolean {
  const el = document.querySelector(getSuggestionSelector(fieldId));
  if (el instanceof HTMLElement) {
    el.focus();
    return true;
  }
  return false;
}

/** Focus the chat textarea */
function focusChatTextarea(): void {
  const textarea = document.querySelector(CHAT_TEXTAREA_SELECTOR);
  if (textarea instanceof HTMLElement) {
    textarea.focus();
  }
}

/** Check if the active element is the chat textarea */
function isChatTextareaFocused(): boolean {
  const active = document.activeElement;
  if (!active) return false;
  return active.matches(CHAT_TEXTAREA_SELECTOR);
}

/** Check if the active element is inside a suggestion container */
function getActiveSuggestionFieldId(): string | null {
  const active = document.activeElement;
  if (!active) return null;
  const container = active.closest("[data-suggestion-field]");
  if (!container) return null;
  return container.getAttribute("data-suggestion-field");
}

export function SuggestionReviewProvider({
  children,
}: SuggestionReviewProviderProps) {
  const t = useTranslations("suggestion");

  // Ordered list of field IDs with pending suggestions.
  // Uses ref to avoid re-renders when suggestions change.
  const pendingRef = useRef<string[]>([]);

  // Current field being reviewed (ref to avoid re-renders on navigation)
  const currentFieldRef = useRef<string | null>(null);

  // State that drives keyboard listener attachment and SuggestionUI behavior
  const [isReviewActive, setIsReviewActive] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  // Announcement text for the aria-live region
  const [announcement, setAnnouncement] = useState("");

  // Ref for isReviewActive to avoid stale closures in event listeners
  const isReviewActiveRef = useRef(false);
  useEffect(() => {
    isReviewActiveRef.current = isReviewActive;
  }, [isReviewActive]);

  const addPending = useCallback((fieldId: string) => {
    if (!pendingRef.current.includes(fieldId)) {
      pendingRef.current.push(fieldId);
      setPendingCount(pendingRef.current.length);
    }
  }, []);

  const removePending = useCallback(
    (fieldId: string) => {
      const idx = pendingRef.current.indexOf(fieldId);
      if (idx === -1) return;

      pendingRef.current.splice(idx, 1);
      setPendingCount(pendingRef.current.length);

      // If in review mode, advance focus after removal
      if (isReviewActiveRef.current) {
        if (pendingRef.current.length === 0) {
          // All done -- deactivate and return to chat
          setIsReviewActive(false);
          currentFieldRef.current = null;
          setAnnouncement(t("reviewComplete"));
          // Delay focus to allow React to process the state update
          requestAnimationFrame(() => {
            focusChatTextarea();
          });
        } else {
          // Advance to the next suggestion (or wrap to first)
          const nextIdx = Math.min(idx, pendingRef.current.length - 1);
          const nextFieldId = pendingRef.current[nextIdx];
          if (nextFieldId) {
            currentFieldRef.current = nextFieldId;
            requestAnimationFrame(() => {
              focusSuggestion(nextFieldId);
            });
          }
        }
      }
    },
    [t],
  );

  const activateReview = useCallback(() => {
    if (pendingRef.current.length === 0) return;

    setIsReviewActive(true);
    setAnnouncement(t("reviewStarted", { count: pendingRef.current.length }));
    const firstFieldId = pendingRef.current[0];
    if (firstFieldId) {
      currentFieldRef.current = firstFieldId;
      // Delay to ensure SuggestionUI containers are in the DOM
      requestAnimationFrame(() => {
        focusSuggestion(firstFieldId);
      });
    }
  }, [t]);

  const deactivateReview = useCallback(() => {
    setIsReviewActive(false);
    currentFieldRef.current = null;
    focusChatTextarea();
  }, []);

  /**
   * Navigate to the next or previous pending suggestion.
   * Returns false if navigation is not possible (at boundary).
   */
  const navigate = useCallback((direction: "next" | "prev"): boolean => {
    const pending = pendingRef.current;
    if (pending.length === 0) return false;

    const currentId = currentFieldRef.current;
    const currentIdx = currentId ? pending.indexOf(currentId) : -1;

    let nextIdx: number;
    if (direction === "next") {
      nextIdx = currentIdx + 1;
      if (nextIdx >= pending.length) {
        // Past end -- deactivate
        return false;
      }
    } else {
      nextIdx = currentIdx - 1;
      if (nextIdx < 0) {
        // Before start -- deactivate
        return false;
      }
    }

    const nextFieldId = pending[nextIdx];
    if (nextFieldId) {
      currentFieldRef.current = nextFieldId;
      focusSuggestion(nextFieldId);
    }
    return true;
  }, []);

  // ── Global keyboard handler ──────────────────────────────────────
  //
  // Two responsibilities:
  // 1. When chat textarea is focused + pending suggestions exist:
  //    Tab activates review mode
  // 2. When review mode is active:
  //    Tab/Shift+Tab navigate between suggestions
  //    (Enter/Escape are handled by SuggestionUI's own listener)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;

      // ── Entry: Tab from chat textarea into review mode ──
      if (!isReviewActiveRef.current) {
        if (
          isChatTextareaFocused() &&
          !e.shiftKey &&
          pendingRef.current.length > 0
        ) {
          e.preventDefault();
          setIsReviewActive(true);
          isReviewActiveRef.current = true;
          setAnnouncement(
            t("reviewStarted", { count: pendingRef.current.length }),
          );
          const firstFieldId = pendingRef.current[0];
          if (firstFieldId) {
            currentFieldRef.current = firstFieldId;
            requestAnimationFrame(() => {
              focusSuggestion(firstFieldId);
            });
          }
        }
        return;
      }

      // ── Navigation within review mode ──
      e.preventDefault();
      const direction = e.shiftKey ? "prev" : "next";
      const moved = navigate(direction);
      if (!moved) {
        // At boundary -- deactivate and return to chat
        setIsReviewActive(false);
        isReviewActiveRef.current = false;
        currentFieldRef.current = null;
        focusChatTextarea();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [navigate, t]);

  // ── Click escape hatch ───────────────────────────────────────────
  //
  // If user clicks somewhere outside a suggestion container during
  // review mode, deactivate review mode.
  useEffect(() => {
    if (!isReviewActive) return;

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;

      // If focus moved to a suggestion container, that's fine
      if (target.closest("[data-suggestion-field]")) {
        // Update current field to match where the user clicked
        const fieldId = getActiveSuggestionFieldId();
        if (fieldId) {
          currentFieldRef.current = fieldId;
        }
        return;
      }

      // Focus moved outside suggestions -- deactivate review mode
      setIsReviewActive(false);
      currentFieldRef.current = null;
    };

    document.addEventListener("focusin", handleFocusIn);
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [isReviewActive]);

  const value: SuggestionReviewContextValue = {
    addPending,
    removePending,
    isReviewActive,
    pendingCount,
    activateReview,
    deactivateReview,
  };

  return (
    <SuggestionReviewContext.Provider value={value}>
      {children}
      {/* Visually hidden live region for screen reader announcements */}
      <output aria-live="assertive" aria-atomic="true" className="sr-only">
        {announcement}
      </output>
    </SuggestionReviewContext.Provider>
  );
}

/**
 * Hook to access the suggestion review context.
 * Must be used within a SuggestionReviewProvider.
 */
export function useSuggestionReview(): SuggestionReviewContextValue {
  const context = useContext(SuggestionReviewContext);

  if (!context) {
    throw new Error(
      "useSuggestionReview must be used within a SuggestionReviewProvider",
    );
  }

  return context;
}

/**
 * Optional hook for components that may or may not be inside the provider.
 * Returns null when outside the provider tree.
 */
export function useOptionalSuggestionReview(): SuggestionReviewContextValue | null {
  return useContext(SuggestionReviewContext);
}
