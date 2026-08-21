/**
 * Geometry of the AI assistant shell, shared by the drawer and its loading
 * skeleton so the two cannot drift apart and make the swap visibly jump.
 *
 * Kept free of the drawer's imports on purpose: the skeleton is `next/dynamic`'s
 * `loading` fallback, so anything it pulls in lands in the initial bundle.
 */

/** Bottom sheet on phones, right-hand rail from `lg` up. */
export const CHAT_DRAWER_GEOMETRY =
  "inset-x-0 bottom-0 h-[80dvh] max-h-[80dvh] rounded-t-2xl border-t lg:top-[10dvh] lg:right-0 lg:left-auto lg:h-[80dvh] lg:max-h-[80dvh] lg:w-(--chat-drawer-width) lg:rounded-none lg:rounded-l-2xl lg:border-t-0 lg:border-r-0 lg:border-l";

/** Sticky green bar at the top of both the drawer and the skeleton. */
export const CHAT_HEADER_CLASSES =
  "flex shrink-0 items-center justify-between rounded-t-2xl bg-digg-green-100 px-4 py-3.5 text-white lg:rounded-none lg:rounded-tl-2xl";
