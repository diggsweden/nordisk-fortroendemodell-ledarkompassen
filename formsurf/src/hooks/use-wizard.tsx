"use client";

/**
 * WizardProvider - multi-page form state on top of a single RHF form.
 *
 * All pages stay MOUNTED at all times (inactive pages are display:none).
 * This provider only tracks which page is visible and gates forward
 * navigation on current-page validity via form.trigger().
 *
 * Navigation rules:
 * - backward (or same page): always allowed
 * - forward by one (next, or goto === current + 1): the CURRENT page must
 *   validate
 * - forward to a page already reached (goto <= highest page landed on):
 *   the CURRENT page must validate
 * - forward past the highest page reached: refused outright. A page is
 *   opened by advancing onto it, never by jumping over the ones before it
 *
 * Together these make the gate an invariant, not just Next-button
 * semantics: every page below the current one passed validation when it was
 * last left, and the user can only edit the page they are standing on. So a
 * submit from the last page can only fail on the last page itself (client
 * side — server disagreements and AI edits to hidden pages are the
 * exceptions, and the error summary lists those by page).
 *
 * An earlier revision let the stepper jump anywhere (`validate: false`) on
 * the argument that gating it "guaranteed nothing" — any blocked jump was two
 * clicks away via an earlier page. That was true of a gate that only checked
 * the page being left; the reach cap is what closes the hole.
 */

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
import { useFormContext } from "react-hook-form";

import { buildFieldPageMap, type WizardPage } from "@/lib/form-wizard";

export type WizardNavigationResult =
  | { ok: true; page: number }
  | { ok: false; error: string };

/**
 * The last refusal the wizard published, for the error summary to render
 * and take focus on.
 *
 * A fresh object per refusal — `attempt` is what makes the second and third
 * try distinguishable from the first. Nothing else changes between them (the
 * same fields are still empty), so identity alone is what tells the summary
 * to pull focus back; a live region cannot, since its content never changes.
 *
 * Two kinds, one panel:
 * - `navigation`: the forward gate refused to open `targetPage` because
 *   `sourcePage` (where the user stands) has invalid fields.
 * - `submit`: the form was rejected on submit — by the client resolver or
 *   by the server — with invalid fields on any page, and optionally a
 *   form-level error that belongs to no field.
 */
export type BlockedNavigation =
  | {
      kind: "navigation";
      /** The page the user tried to open */
      targetPage: number;
      /** The page that failed to validate — the one they are standing on */
      sourcePage: number;
      /** Field ids on `sourcePage` that are invalid, in schema order */
      fieldIds: string[];
      /** 1-based count of refusals so far this session */
      attempt: number;
    }
  | {
      kind: "submit";
      /** Invalid field ids, any page, in the order they were reported */
      fieldIds: string[];
      /** A rejection that belongs to no field (server-side, form-level) */
      formError?: string;
      /** 1-based count of refusals so far this session */
      attempt: number;
    };

export type WizardContextValue = {
  pages: WizardPage[];
  /** 1-based current page */
  currentPage: number;
  /**
   * 1-based highest page the user has landed on. The stepper may revisit
   * any page up to it; nothing may jump past it.
   */
  maxReached: number;
  /**
   * Navigate to a page (forward moves validate the current page, and may
   * not pass the highest page reached).
   *
   * `focusOnError` (default true) controls whether a failed validation is
   * reported to the user — it publishes the refusal as `useBlockedNavigation`,
   * which the error summary renders and focuses. LLM tool wiring should pass
   * `focusOnError: false` so failed tool navigation doesn't yank focus
   * while the user types.
   *
   * `scroll` (default true) controls whether landing on the page scrolls its
   * heading to the top of the viewport. Step-indicator clicks pass false:
   * the user is already looking at the stepper, so moving the page under
   * them is disorienting.
   */
  goToPage: (
    page: number,
    options?: {
      focusOnError?: boolean;
      scroll?: boolean;
    },
  ) => Promise<WizardNavigationResult>;
  next: () => Promise<WizardNavigationResult>;
  previous: () => Promise<WizardNavigationResult>;
  /**
   * Publish a rejected submit for the error summary to render and focus.
   * `fieldIds` may span pages; `formError` is a rejection with no field.
   */
  publishSubmitRefusal: (fieldIds: string[], formError?: string) => void;
  /**
   * Put focus on a field wherever it lives: navigates to its page first if
   * that page is not the current one, then focuses RHF's registered ref
   * once the page has rendered. Resolves to the navigation result when a
   * move was needed, so a refused move (forward onto a gated page) is
   * visible to the caller.
   */
  focusField: (fieldId: string) => Promise<WizardNavigationResult>;
  /**
   * Whether the last navigation asked for the landing scroll. Read from the
   * page-change effect, which runs after the commit that set it.
   */
  shouldScrollOnLand: () => boolean;
  /** Which page a field lives on */
  pageForField: (fieldId: string) => WizardPage | undefined;
  /**
   * Synchronous read of the current page. Unlike `currentPage` (state, only
   * updated on React commit), this is correct immediately after a goToPage
   * resolves — needed when several tool calls navigate in one assistant turn.
   */
  getCurrentPage: () => number;
};

const WizardContext = createContext<WizardContextValue | null>(null);

/**
 * Kept OUT of WizardContextValue on purpose: consumers memoize over the
 * wizard value (see the tool API in ChatProvider), and a refusal is not a
 * page change. Separate context, separate subscribers — only the error
 * summary re-renders when something is refused.
 */
const BlockedNavigationContext = createContext<BlockedNavigation | null>(null);

type WizardProviderProps = {
  /** Resolved pages from prepareWizardPages; null renders children bare */
  pages: WizardPage[] | null;
  children: ReactNode;
};

export function WizardProvider({ pages, children }: WizardProviderProps) {
  if (!pages || pages.length === 0) {
    return <>{children}</>;
  }
  return <WizardProviderInner pages={pages}>{children}</WizardProviderInner>;
}

function WizardProviderInner({
  pages,
  children,
}: {
  pages: WizardPage[];
  children: ReactNode;
}) {
  const { trigger, getFieldState, setFocus } = useFormContext();
  const [currentPage, setCurrentPage] = useState(1);
  const [maxReached, setMaxReached] = useState(1);
  const [blocked, setBlocked] = useState<BlockedNavigation | null>(null);
  const attemptsRef = useRef(0);
  // Synchronous mirrors of currentPage / maxReached. setState only lands on
  // the next React commit, so when several tool calls navigate within one
  // assistant turn (no re-render between them) the state closure is stale —
  // all navigation logic reads/writes these refs instead.
  const currentPageRef = useRef(1);
  const maxReachedRef = useRef(1);
  // Landing-scroll intent of the last navigation. A ref, not state: the
  // page-change effect reads it after the commit that set it, and it must not
  // widen the context identity that downstream consumers memoize over.
  const scrollOnLandRef = useRef(true);
  // Field to focus once the page holding it is on screen. Set by focusField
  // after navigating; consumed by the effect below. It cannot be focused in
  // the same turn, since the page it lives on is still `hidden` until React
  // commits the navigation.
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  // Mirror of `blocked` for focusField, which needs the value at call time
  // without re-creating itself on every refusal. Written after commit, not
  // during render; focusField only runs from event handlers, so it always
  // sees the committed value.
  const blockedRef = useRef<BlockedNavigation | null>(null);
  useEffect(() => {
    blockedRef.current = blocked;
  }, [blocked]);

  const fieldPageMap = useMemo(() => buildFieldPageMap(pages), [pages]);

  // NOTE: after a successful navigation, closures created before the call
  // still hold the OLD currentPage — callers that need the landed page must
  // use the returned `{ ok: true, page }` value or getCurrentPage(), not
  // re-read the currentPage state field.
  const goToPage = useCallback(
    async (
      target: number,
      options?: {
        focusOnError?: boolean;
        scroll?: boolean;
      },
    ): Promise<WizardNavigationResult> => {
      if (!Number.isInteger(target) || target < 1 || target > pages.length) {
        return {
          ok: false,
          error: `Page ${target} does not exist (form has ${pages.length} pages).`,
        };
      }

      const current = currentPageRef.current;
      // Already there: nothing to validate, nothing to land, and a standing
      // refusal is about THIS page, so it stays (clicking the current step
      // must not make the "what is still missing" list vanish).
      if (target === current) {
        return { ok: true, page: current };
      }
      if (target > current) {
        // A page is opened by advancing onto it. Jumping past the highest
        // page reached would skip pages that have never been validated.
        if (target > maxReachedRef.current + 1) {
          return {
            ok: false,
            error: `Page ${target} has not been reached yet; the wizard opens pages one at a time (highest reached: ${maxReachedRef.current}).`,
          };
        }

        const currentFields = pages[current - 1].fieldIds;
        // shouldFocus: false unconditionally. RHF would put focus on the
        // first invalid field, which says nothing about WHY the jump was
        // refused or how much is left to fill in — the error summary owns
        // that focus, and two things cannot take it.
        const valid = await trigger(currentFields, { shouldFocus: false });
        if (!valid) {
          if (options?.focusOnError ?? true) {
            attemptsRef.current += 1;
            setBlocked({
              kind: "navigation",
              targetPage: target,
              sourcePage: current,
              fieldIds: currentFields.filter((id) => getFieldState(id).invalid),
              attempt: attemptsRef.current,
            });
          }
          return {
            ok: false,
            error: `Page ${current} has validation errors; fix them before moving forward.`,
          };
        }
      }

      // Any move that lands retires the refusal: the summary is about a jump
      // that did not happen. React bails out when it is already null.
      setBlocked(null);
      currentPageRef.current = target;
      if (target > maxReachedRef.current) {
        maxReachedRef.current = target;
        setMaxReached(target);
      }
      scrollOnLandRef.current = options?.scroll ?? true;
      setCurrentPage(target);
      return { ok: true, page: target };
    },
    [pages, trigger, getFieldState],
  );

  const next = useCallback(
    () => goToPage(currentPageRef.current + 1),
    [goToPage],
  );
  const previous = useCallback(
    () => goToPage(currentPageRef.current - 1),
    [goToPage],
  );

  const publishSubmitRefusal = useCallback(
    (fieldIds: string[], formError?: string) => {
      attemptsRef.current += 1;
      setBlocked({
        kind: "submit",
        fieldIds,
        formError,
        attempt: attemptsRef.current,
      });
    },
    [],
  );

  const focusField = useCallback(
    async (fieldId: string): Promise<WizardNavigationResult> => {
      const page = fieldPageMap.get(fieldId);
      const current = currentPageRef.current;
      if (!page || page.page === current) {
        setFocus(fieldId);
        return { ok: true, page: current };
      }
      // Reaching a field on another page must not retire the refusal that
      // listed it: the user is working through that list. goToPage clears
      // `blocked`, so it is re-published as-is after the move lands.
      const refusal = blockedRef.current;
      const result = await goToPage(page.page, { scroll: false });
      if (result.ok) {
        setBlocked(refusal);
        setPendingFocus(fieldId);
      }
      return result;
    },
    [fieldPageMap, goToPage, setFocus],
  );

  // Runs AFTER every descendant's effects (children first), so the field
  // wins over the landing focus the page heading would otherwise take.
  useEffect(() => {
    if (!pendingFocus) return;
    setPendingFocus(null);
    setFocus(pendingFocus);
  }, [pendingFocus, setFocus]);

  const getCurrentPage = useCallback(() => currentPageRef.current, []);

  const shouldScrollOnLand = useCallback(() => scrollOnLandRef.current, []);

  const pageForField = useCallback(
    (fieldId: string) => fieldPageMap.get(fieldId),
    [fieldPageMap],
  );

  // Memoized so context identity only changes on real page changes —
  // downstream consumers (e.g. the tool API) memoize over [wizard].
  const value = useMemo<WizardContextValue>(
    () => ({
      pages,
      currentPage,
      maxReached,
      goToPage,
      next,
      previous,
      publishSubmitRefusal,
      focusField,
      pageForField,
      getCurrentPage,
      shouldScrollOnLand,
    }),
    [
      pages,
      currentPage,
      maxReached,
      goToPage,
      next,
      previous,
      publishSubmitRefusal,
      focusField,
      pageForField,
      getCurrentPage,
      shouldScrollOnLand,
    ],
  );

  return (
    <WizardContext.Provider value={value}>
      <BlockedNavigationContext.Provider value={blocked}>
        {children}
      </BlockedNavigationContext.Provider>
    </WizardContext.Provider>
  );
}

/** Access the wizard. Throws outside a WizardProvider with pages. */
export function useWizard(): WizardContextValue {
  const ctx = useContext(WizardContext);
  if (!ctx) {
    throw new Error("useWizard must be used within a WizardProvider");
  }
  return ctx;
}

/** Optional variant — null on single-page forms. */
export function useOptionalWizard(): WizardContextValue | null {
  return useContext(WizardContext);
}

/**
 * The last refusal, or null when the last navigation landed.
 * Null outside a WizardProvider with pages, so single-page forms can call it.
 */
export function useBlockedNavigation(): BlockedNavigation | null {
  return useContext(BlockedNavigationContext);
}
