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
 * - forward (next or goto > current): the CURRENT page must validate.
 *   Skipped pages are not validated — final submit validates everything.
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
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
  /** Navigate to a page (forward moves validate the current page) */
  goToPage: (page: number) => Promise<WizardNavigationResult>;
  next: () => Promise<WizardNavigationResult>;
  previous: () => Promise<WizardNavigationResult>;
  /** Which page a field lives on */
  pageForField: (fieldId: string) => WizardPage | undefined;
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

  const fieldPageMap = useMemo(() => buildFieldPageMap(pages), [pages]);

  const goToPage = useCallback(
    async (target: number): Promise<WizardNavigationResult> => {
      if (!Number.isInteger(target) || target < 1 || target > pages.length) {
        return {
          ok: false,
          error: `Page ${target} does not exist (form has ${pages.length} pages).`,
        };
      }

      if (target > currentPage) {
        const currentFields = pages[currentPage - 1].fieldIds;
        const valid = await trigger(currentFields, { shouldFocus: true });
        if (!valid) {
          return {
            ok: false,
            error: `Page ${currentPage} has validation errors; fix them before moving forward.`,
          };
        }
      }

      setCurrentPage(target);
      return { ok: true, page: target };
    },
    [currentPage, pages, trigger],
  );

  const next = useCallback(
    () => goToPage(currentPage + 1),
    [goToPage, currentPage],
  );
  const previous = useCallback(
    () => goToPage(currentPage - 1),
    [goToPage, currentPage],
  );

  const pageForField = useCallback(
    (fieldId: string) => fieldPageMap.get(fieldId),
    [fieldPageMap],
  );

  const value: WizardContextValue = {
    pages,
    currentPage,
    goToPage,
    next,
    previous,
    pageForField,
  };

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
