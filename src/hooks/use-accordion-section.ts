"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

/**
 * Open-state for one collapsible report section.
 *
 * Report sections are collapsed by default so the page reads as an overview,
 * which puts two obligations on every one of them: an expand/collapse-all
 * control, and a print that shows the whole analysis regardless of what the
 * reader happens to have open. Sections share this hook rather than each
 * re-implementing the print dance.
 */
export type AccordionSection = {
  /** Values currently open — feed straight to `<Accordion value>`. */
  readonly open: string[];
  /** Feed straight to `<Accordion onValueChange>`. */
  readonly setOpen: (next: string[]) => void;
  /** True when every value is open — pick the toggle's label from this. */
  readonly allOpen: boolean;
  /** Expand everything, or collapse everything when already all open. */
  readonly toggleAll: () => void;
};

export function useAccordionSection(values: string[]): AccordionSection {
  const [open, setOpen] = useState<string[]>([]);
  const preprintOpen = useRef<string[] | null>(null);
  const allOpen = values.length > 0 && open.length === values.length;

  // `values` is a fresh array every render, so the print listeners and the
  // toggle read it through a ref — they always want the latest values, and
  // depending on the array's identity would re-subscribe on every render.
  const valuesRef = useRef(values);
  valuesRef.current = values;

  useEffect(() => {
    // Ref reads/writes must live outside the setOpen updaters: React
    // StrictMode double-invokes updater functions, so any side effect inside
    // one (like mutating preprintOpen) runs twice and corrupts state.
    const expandForPrint = () => {
      preprintOpen.current = open;
      // flushSync: the browser captures print layout right after beforeprint,
      // so the expansion must hit the DOM synchronously.
      flushSync(() => {
        setOpen([...valuesRef.current]);
      });
    };
    const restoreAfterPrint = () => {
      const saved = preprintOpen.current;
      preprintOpen.current = null;
      if (saved !== null) setOpen(saved);
    };
    window.addEventListener("beforeprint", expandForPrint);
    window.addEventListener("afterprint", restoreAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", expandForPrint);
      window.removeEventListener("afterprint", restoreAfterPrint);
    };
  }, [open]);

  const toggleAll = useCallback(() => {
    setOpen(allOpen ? [] : [...valuesRef.current]);
  }, [allOpen]);

  return { open, setOpen, allOpen, toggleAll };
}
