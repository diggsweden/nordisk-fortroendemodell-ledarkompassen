/**
 * Geometry of the AI assistant shell, shared by the drawer and its loading
 * skeleton so the two cannot drift apart and make the swap visibly jump.
 *
 * Kept free of the drawer's imports on purpose: the skeleton is `next/dynamic`'s
 * `loading` fallback, so anything it pulls in lands in the initial bundle.
 */

/**
 * Full-height sheet on phones, right-hand rail from `lg` up.
 *
 * The sheet takes the whole viewport rather than a fraction of it. A partial
 * height sounds considerate but measured out at zero form fields visible above
 * it on a 390x664 phone — only the site header and the page title — while
 * costing the message log more than half its space. Closing the sheet is the
 * affordance for seeing the form: same one tap, and the conversation survives
 * it.
 *
 * `dvh` rather than `vh` so the height tracks the browser chrome and — via
 * `interactiveWidget: "resizes-content"` in the locale layout — the software
 * keyboard. Being a full 100 of them is also what keeps the keyboard case
 * self-correcting: a percentage would hand a fixed-height composer most of an
 * already-halved viewport.
 */
export const CHAT_DRAWER_GEOMETRY =
  "inset-x-0 bottom-0 h-dvh max-h-dvh border-t lg:top-[10dvh] lg:right-0 lg:left-auto lg:h-[80dvh] lg:max-h-[80dvh] lg:w-(--chat-drawer-width) lg:rounded-l-2xl lg:border-t-0 lg:border-r-0 lg:border-l";

/** Sticky green bar at the top of both the drawer and the skeleton. */
export const CHAT_HEADER_CLASSES =
  "flex shrink-0 items-center justify-between gap-1 bg-digg-green-100 px-4 py-3.5 text-white lg:rounded-tl-2xl";
