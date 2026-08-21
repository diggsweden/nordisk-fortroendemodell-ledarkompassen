/**
 * Geometry of the AI assistant shell, shared by the drawer and its loading
 * skeleton so the two cannot drift apart and make the swap visibly jump.
 *
 * Kept free of the drawer's imports on purpose: the skeleton is `next/dynamic`'s
 * `loading` fallback, so anything it pulls in lands in the initial bundle.
 */

/**
 * Bottom sheet on phones, right-hand rail from `lg` up.
 *
 * The sheet height is driven by `data-expanded` on the shell: the default leaves
 * the form visible above it, and expanding takes the full viewport for reading a
 * long answer. `dvh` rather than `vh` so both track the browser chrome and — via
 * `interactiveWidget: "resizes-content"` in the locale layout — the keyboard.
 * The rail ignores both states; at `lg` there is no competition for the height.
 *
 * `min-h` is what keeps the collapsed sheet honest: 65% of a viewport the
 * keyboard has already halved is under 240px, and the composer's fixed ~175px
 * would leave the log a few pixels again. Below that floor the sheet just takes
 * the whole viewport — with the keyboard up there is no form to uncover anyway.
 */
export const CHAT_DRAWER_GEOMETRY =
  "inset-x-0 bottom-0 h-[65dvh] max-h-dvh min-h-[min(26rem,100dvh)] rounded-t-2xl border-t data-[expanded=true]:h-dvh data-[expanded=true]:rounded-t-none lg:top-[10dvh] lg:right-0 lg:left-auto lg:h-[80dvh] lg:max-h-[80dvh] lg:min-h-0 lg:w-(--chat-drawer-width) lg:rounded-none lg:rounded-l-2xl lg:border-t-0 lg:border-r-0 lg:border-l lg:data-[expanded=true]:h-[80dvh] lg:data-[expanded=true]:rounded-l-2xl";

/** Sticky green bar at the top of both the drawer and the skeleton. */
export const CHAT_HEADER_CLASSES =
  "flex shrink-0 items-center justify-between gap-1 rounded-t-2xl bg-digg-green-100 px-4 py-3.5 text-white group-data-[expanded=true]/shell:rounded-t-none lg:rounded-none lg:rounded-tl-2xl";
