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
 * - forward (next or goto > current): the CURRENT page must validate, unless
 *   the caller passes `validate: false`.
 *   Skipped pages are not validated — final submit validates everything.
 *
 * The gate is advance semantics for the Next button, not an invariant. It
 * cannot be one: skipped pages go unvalidated, backward moves are free, and
 * the final submit checks everything anyway — so any blocked forward jump was
 * always reachable in two clicks via an earlier page. The stepper therefore
 * navigates unconditionally (`validate: false`); gating it only added
 * friction, and contradicted its own badges, which advertise which steps have
 * errors to go and fix.
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useFormContext } from "react-hook-form";

import { buildFieldPageMap, type WizardPage } from "@/lib/form-wizard";

export type WizardNavigationResult =
  | { ok: true; page: number }
  | { ok: false; error: string };

export type WizardContextValue = {
  pages: WizardPage[];
  /** 1-based current page */
  currentPage: number;
  /**
   * Navigate to a page (forward moves validate the current page).
   *
   * `focusOnError` (default true) controls whether a failed validation
   * focuses the first invalid field. LLM tool wiring should pass
   * `focusOnError: false` so failed tool navigation doesn't yank focus
   * while the user types.
   *
   * `scroll` (default true) controls whether landing on the page scrolls its
   * heading to the top of the viewport. Step-indicator clicks pass false:
   * the user is already looking at the stepper, so moving the page under
   * them is disorienting.
   *
   * `validate` (default true) controls whether a forward move gates on the
   * current page. The stepper passes false — see the navigation rules above.
   */
  goToPage: (
    page: number,
    options?: {
      focusOnError?: boolean;
      scroll?: boolean;
      validate?: boolean;
    },
  ) => Promise<WizardNavigationResult>;
  next: () => Promise<WizardNavigationResult>;
  previous: () => Promise<WizardNavigationResult>;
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
  const { trigger } = useFormContext();
  const [currentPage, setCurrentPage] = useState(1);
  // Synchronous mirror of currentPage. setCurrentPage only lands on the next
  // React commit, so when several tool calls navigate within one assistant
  // turn (no re-render between them) the state closure is stale — all
  // navigation logic reads/writes this ref instead.
  const currentPageRef = useRef(1);
  // Landing-scroll intent of the last navigation. A ref, not state: the
  // page-change effect reads it after the commit that set it, and it must not
  // widen the context identity that downstream consumers memoize over.
  const scrollOnLandRef = useRef(true);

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
        validate?: boolean;
      },
    ): Promise<WizardNavigationResult> => {
      if (!Number.isInteger(target) || target < 1 || target > pages.length) {
        return {
          ok: false,
          error: `Page ${target} does not exist (form has ${pages.length} pages).`,
        };
      }

      const current = currentPageRef.current;
      if (target > current && (options?.validate ?? true)) {
        const currentFields = pages[current - 1].fieldIds;
        const valid = await trigger(currentFields, {
          shouldFocus: options?.focusOnError ?? true,
        });
        if (!valid) {
          return {
            ok: false,
            error: `Page ${current} has validation errors; fix them before moving forward.`,
          };
        }
      }

      currentPageRef.current = target;
      scrollOnLandRef.current = options?.scroll ?? true;
      setCurrentPage(target);
      return { ok: true, page: target };
    },
    [pages, trigger],
  );

  const next = useCallback(
    () => goToPage(currentPageRef.current + 1),
    [goToPage],
  );
  const previous = useCallback(
    () => goToPage(currentPageRef.current - 1),
    [goToPage],
  );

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
      goToPage,
      next,
      previous,
      pageForField,
      getCurrentPage,
      shouldScrollOnLand,
    }),
    [
      pages,
      currentPage,
      goToPage,
      next,
      previous,
      pageForField,
      getCurrentPage,
      shouldScrollOnLand,
    ],
  );

  return (
    <WizardContext.Provider value={value}>{children}</WizardContext.Provider>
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
