import { expect, type Page } from "@playwright/test";

/**
 * Navigate to a form page and wait until its client JS has run.
 *
 * Form pages are `"use cache"` prerenders, so `page.goto` resolves with the
 * whole server-rendered surface already in the DOM — including the wizard's
 * prev/next controls. Clicking them before React attaches its handlers is a
 * silent no-op: Playwright's actionability checks cover visible/stable/
 * enabled/receives-events, none of which say anything about event listeners.
 *
 * The chat subtree is `next/dynamic` with `ssr: false` (see
 * `components/chat/chat-drawer-mount.tsx`), so `#chat-drawer` cannot appear
 * before the client bundle runs — its presence is the hydration signal. This
 * is slightly conservative (the lazy chunk resolves after root hydration
 * starts) which is exactly what we want from a gate.
 *
 * Use this instead of `page.goto` in any spec that interacts with the page
 * rather than only asserting on it.
 */
export async function gotoHydrated(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("#chat-drawer")).toBeAttached();
}
