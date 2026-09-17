"use client";

import { useEffect } from "react";

/**
 * Moves focus to the report heading once the report has rendered.
 *
 * Submitting the self-assessment runs an analysis that takes over a minute
 * behind a modal, then redirects here. When that modal unmounts the element
 * that had focus goes with it, so focus falls back to <body>. The App Router
 * does call focus() on the new segment, but it never makes that element
 * focusable, so on a plain <main> the call is a no-op — the page changes
 * completely and focus is left at the top of the document with no indication
 * that the report a user waited a minute for is now on screen.
 *
 * A focus move is the mechanism that survives the whole interface being
 * replaced; a live region cannot, because the region announcing the wait is
 * unmounted by the same navigation.
 *
 * The guard keeps this to the case it is for: if anything other than <body>
 * holds focus, the user has already started interacting (the report streams
 * in under Suspense, so it can arrive after a tab press) and moving focus
 * would take the page away from them.
 */
export function FocusReportHeading({ targetId }: { targetId: string }) {
  useEffect(() => {
    const active = document.activeElement;
    if (
      active &&
      active !== document.body &&
      active !== document.documentElement
    ) {
      return;
    }
    document.getElementById(targetId)?.focus({ preventScroll: true });
  }, [targetId]);

  return null;
}
