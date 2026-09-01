"use client";

/**
 * SuggestionReviewProvider - Coordinates focus and keyboard flow across
 * multiple AI edit suggestions.
 *
 * When the AI creates edit suggestions via editFields, this provider tracks which
 * fields have pending suggestions. When the user presses Tab from the chat textarea
 * (or from a suggestion container), "review mode" activates: focus moves to the
 * first pending suggestion, and Tab/Shift+Tab cycle through them.
 *
 * This provider owns ALL keyboard handling for suggestions:
 * - Tab / Shift+Tab: navigate between suggestions
 * - Enter: accept current suggestion (via FieldHandler.confirmSuggestion)
 * - Escape: reject current suggestion (via FieldHandler.rejectSuggestion)
 *
 * SuggestionUI is a pure display component with click handlers only.
 *
 * Design principles:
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
  useMemo,
  useRef,
  useState,
} from "react";

import { usePoliteAnnouncer } from "@/components/a11y/polite-announcer";
import { useFieldHandlers } from "./use-field-handlers";

/** Selector for the chat textarea (used by ChatDrawer too) */
const CHAT_TEXTAREA_SELECTOR = '[data-slot="input-group-control"]';

/** Selector for a suggestion container within a specific field wrapper */
function getSuggestionSelector(fieldId: string): string {
  return `[data-field-name="${fieldId}"] [data-suggestion]`;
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
  /** Field IDs with pending suggestions (reactive, for per-page badges) */
  pendingFieldIds: string[];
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
 * Scrolls the parent field wrapper into view with padding so the full
 * suggestion is visible, then focuses the suggestion element.
 * Returns true if the element was found and focused.
 */
function focusSuggestion(fieldId: string): boolean {
  const el = document.querySelector(getSuggestionSelector(fieldId));
  if (!(el instanceof HTMLElement)) return false;

  // Scroll the field wrapper (not just the suggestion) into view
  // so the user sees the field label + suggestion together
  const wrapper = el.closest("[data-field-name]");
  (wrapper ?? el).scrollIntoView({ behavior: "smooth", block: "nearest" });

  // preventScroll since we already handled scrolling above
  el.focus({ preventScroll: true });
  return true;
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

/** Check if the active element is inside a suggestion and return its field ID */
function getActiveSuggestionFieldId(): string | null {
  const active = document.activeElement;
  if (!active) return null;
  // Check if inside a suggestion container
  if (!active.closest("[data-suggestion]")) return null;
  // Get field ID from the parent field wrapper
  const wrapper = active.closest("[data-field-name]");
  if (!wrapper) return null;
  return wrapper.getAttribute("data-field-name");
}

/**
 * Narrow pending field IDs to those on the currently-visible wizard page,
 * returned in DOM order.
 *
 * Review is scoped to the current page: inactive wizard pages render with the
 * `hidden` attribute (display:none), so their suggestions can't be focused —
 * cycling must skip them. Suggestions on other pages stay pending (their page
 * still shows a badge) and become reviewable once the user navigates there.
 * On single-page forms nothing is hidden, so every pending suggestion is kept.
 */
function pendingOnActivePage(pending: string[]): string[] {
  return pending
    .filter((fieldId) => {
      const el = document.querySelector(`[data-field-name="${fieldId}"]`);
      return el instanceof HTMLElement && el.closest("[hidden]") === null;
    })
    .sort((a, b) => {
      const elA = document.querySelector(`[data-field-name="${a}"]`);
      const elB = document.querySelector(`[data-field-name="${b}"]`);
      if (!elA || !elB) return 0;
      return elA.compareDocumentPosition(elB) & Node.DOCUMENT_POSITION_FOLLOWING
        ? -1
        : 1;
    });
}

export function SuggestionReviewProvider({
  children,
}: SuggestionReviewProviderProps) {
  const t = useTranslations("suggestion");
  const { getHandler } = useFieldHandlers();

  // Ordered list of field IDs with pending suggestions.
  // Uses ref to avoid re-renders when suggestions change.
  const pendingRef = useRef<string[]>([]);

  // Current field being reviewed (ref to avoid re-renders on navigation)
  const currentFieldRef = useRef<string | null>(null);

  // State that drives keyboard listener attachment and SuggestionUI behavior
  const [isReviewActive, setIsReviewActive] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingFieldIds, setPendingFieldIds] = useState<string[]>([]);

  // Announcement text for the assertive region. Everything written here is a
  // response to a keypress, so interrupting is the point.
  const [announcement, setAnnouncement] = useState("");

  // Suggestions arriving is not user-initiated, and it lands within
  // milliseconds of the assistant's reply being announced — an assertive
  // region here would cut the reply off. It goes through the shared polite
  // region instead, which queues the two in order.
  const politeAnnouncer = usePoliteAnnouncer();
  const prevPendingCountRef = useRef(0);
  useEffect(() => {
    if (prevPendingCountRef.current === 0 && pendingCount > 0) {
      politeAnnouncer?.announce(t("suggestionsReady", { count: pendingCount }));
    }
    prevPendingCountRef.current = pendingCount;
  }, [pendingCount, politeAnnouncer, t]);

  // Ref for isReviewActive to avoid stale closures in event listeners
  const isReviewActiveRef = useRef(false);
  useEffect(() => {
    isReviewActiveRef.current = isReviewActive;
  }, [isReviewActive]);

  const addPending = useCallback((fieldId: string) => {
    if (!pendingRef.current.includes(fieldId)) {
      pendingRef.current.push(fieldId);
      setPendingCount(pendingRef.current.length);
      setPendingFieldIds([...pendingRef.current]);
    }
  }, []);

  const removePending = useCallback(
    (fieldId: string) => {
      const idx = pendingRef.current.indexOf(fieldId);
      if (idx === -1) return;

      // Position within the current page's suggestions before removal, so we
      // can land on the neighbouring one afterwards.
      const activeIdx = pendingOnActivePage(pendingRef.current).indexOf(
        fieldId,
      );

      pendingRef.current.splice(idx, 1);
      setPendingCount(pendingRef.current.length);
      setPendingFieldIds([...pendingRef.current]);

      if (!isReviewActiveRef.current) return;

      // Advance only among suggestions on the current page. Pending
      // suggestions on other pages don't end review — they're reviewed when
      // the user navigates to their page.
      const active = pendingOnActivePage(pendingRef.current);
      if (active.length === 0) {
        // Nothing left on this page -- deactivate and return to chat
        setIsReviewActive(false);
        currentFieldRef.current = null;
        setAnnouncement(t("reviewComplete"));
        // Delay focus to allow React to process the state update
        requestAnimationFrame(() => {
          focusChatTextarea();
        });
        return;
      }

      const nextIdx = Math.min(
        activeIdx === -1 ? 0 : activeIdx,
        active.length - 1,
      );
      const nextFieldId = active[nextIdx];
      if (nextFieldId) {
        currentFieldRef.current = nextFieldId;
        requestAnimationFrame(() => {
          focusSuggestion(nextFieldId);
        });
      }
    },
    [t],
  );

  const activateReview = useCallback(() => {
    const active = pendingOnActivePage(pendingRef.current);
    if (active.length === 0) return;

    setIsReviewActive(true);
    setAnnouncement(t("reviewStarted", { count: active.length }));
    const firstFieldId = active[0];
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

  /** Activate review mode and focus the first suggestion on the current page */
  const enterReviewMode = useCallback(() => {
    // Only the current page's suggestions are reviewable (others are on
    // display:none pages). pendingOnActivePage returns them in DOM order, so
    // Tab moves top-to-bottom.
    const active = pendingOnActivePage(pendingRef.current);
    if (active.length === 0) return;

    setIsReviewActive(true);
    isReviewActiveRef.current = true;
    setAnnouncement(t("reviewStarted", { count: active.length }));
    const firstFieldId = active[0];
    if (firstFieldId) {
      currentFieldRef.current = firstFieldId;
      requestAnimationFrame(() => {
        focusSuggestion(firstFieldId);
      });
    }
  }, [t]);

  /** Deactivate review mode and return focus to chat */
  const exitReviewMode = useCallback(() => {
    setIsReviewActive(false);
    isReviewActiveRef.current = false;
    currentFieldRef.current = null;
    focusChatTextarea();
  }, []);

  /**
   * Navigate to the next or previous pending suggestion.
   * Returns false if navigation is not possible (at boundary).
   */
  const navigate = useCallback((direction: "next" | "prev"): boolean => {
    // Cycle only through the current page's suggestions.
    const active = pendingOnActivePage(pendingRef.current);
    if (active.length === 0) return false;

    const currentId = currentFieldRef.current;
    const currentIdx = currentId ? active.indexOf(currentId) : -1;

    let nextIdx: number;
    if (direction === "next") {
      nextIdx = currentIdx + 1;
      if (nextIdx >= active.length) {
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

    const nextFieldId = active[nextIdx];
    if (nextFieldId) {
      currentFieldRef.current = nextFieldId;
      focusSuggestion(nextFieldId);
    }
    return true;
  }, []);

  // ── Global keyboard handler ──────────────────────────────────────
  //
  // Responsibilities:
  // 1. Entry into review mode:
  //    - Tab from chat textarea when pending suggestions exist
  //    - Tab from a suggestion container when not in review mode
  // 2. Navigation within review mode:
  //    - Tab / Shift+Tab: move between suggestions
  // 3. Accept/reject within review mode:
  //    - Enter: accept current suggestion
  //    - Escape: reject current suggestion
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key;

      // ── Not in review mode: check for entry conditions ──
      if (!isReviewActiveRef.current) {
        if (key !== "Tab") return;

        // Only enter review when the current page has suggestions; off-page
        // ones are handled when the user navigates to their page.
        const hasPending = pendingOnActivePage(pendingRef.current).length > 0;
        if (!hasPending) return;

        // Entry from chat textarea (Tab only, not Shift+Tab)
        if (isChatTextareaFocused() && !e.shiftKey) {
          e.preventDefault();
          enterReviewMode();
          return;
        }

        // Entry from a suggestion container
        const activeSuggestionFieldId = getActiveSuggestionFieldId();
        if (activeSuggestionFieldId) {
          e.preventDefault();
          // Start review mode at the current suggestion, then navigate
          setIsReviewActive(true);
          isReviewActiveRef.current = true;
          currentFieldRef.current = activeSuggestionFieldId;
          setAnnouncement(
            t("reviewStarted", {
              count: pendingOnActivePage(pendingRef.current).length,
            }),
          );
          const direction = e.shiftKey ? "prev" : "next";
          const moved = navigate(direction);
          if (!moved) {
            exitReviewMode();
          }
          return;
        }

        return;
      }

      // ── In review mode ──

      // Tab / Shift+Tab: navigate between suggestions
      if (key === "Tab") {
        e.preventDefault();
        const direction = e.shiftKey ? "prev" : "next";
        const moved = navigate(direction);
        if (!moved) {
          exitReviewMode();
        }
        return;
      }

      // Enter: accept current suggestion
      if (key === "Enter") {
        const currentId = currentFieldRef.current;
        if (!currentId) return;

        // Only handle if focus is inside a suggestion container
        if (!getActiveSuggestionFieldId()) return;

        e.preventDefault();
        const handler = getHandler(currentId);
        handler?.confirmSuggestion();
        return;
      }

      // Escape: reject current suggestion
      if (key === "Escape") {
        const currentId = currentFieldRef.current;
        if (!currentId) return;

        // Only handle if focus is inside a suggestion container
        if (!getActiveSuggestionFieldId()) return;

        e.preventDefault();
        const handler = getHandler(currentId);
        handler?.rejectSuggestion();
        return;
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [navigate, t, getHandler, enterReviewMode, exitReviewMode]);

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
      if (target.closest("[data-suggestion]")) {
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

  // Memoized so consumers (and effects that depend on this context) don't see
  // a new object identity on every provider render — e.g. announcement changes.
  const value: SuggestionReviewContextValue = useMemo(
    () => ({
      addPending,
      removePending,
      isReviewActive,
      pendingCount,
      pendingFieldIds,
      activateReview,
      deactivateReview,
    }),
    [
      addPending,
      removePending,
      isReviewActive,
      pendingCount,
      pendingFieldIds,
      activateReview,
      deactivateReview,
    ],
  );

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
