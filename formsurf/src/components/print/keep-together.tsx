/**
 * Page-break grouping for reports, shared by every form's report component.
 *
 * Page breaks are stylesheet rules, and only take effect when a report is
 * printed (the PDF, or the browser's own print). A self-contained unit — a
 * paragraph, a card, a label over a short list — avoids breaking inside, so
 * the engine moves it to the next page whole when it doesn't fit where it is.
 *
 * Chromium moves such a unit even when it is taller than a page (and then
 * splits it there), so units stay small: a long card then starts a fresh
 * page, like a chapter. A whole section is never one unit. A heading over a
 * list of cards avoids a break after itself (`HeadedBlocks`), so it travels
 * with the first card, and each card is its own unit.
 */

import type { ReactNode } from "react";

/** A small heading-and-content group, or a self-contained block (a card). */
export const keepTogether = "break-inside-avoid";

/**
 * A heading followed by blocks, with no page break between the heading and
 * the first block, so the heading is never left at the foot of a page.
 *
 * `break-after: avoid` on the heading rather than one wrapper around heading
 * and first block: when that block keeps itself together and is taller than
 * the space left, Chromium breaks such a wrapper right after the heading
 * (the only break it can take) and strands it, while `break-after` moves the
 * heading along with the block.
 */
export function HeadedBlocks({
  heading,
  children,
}: {
  heading: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <div className="break-after-avoid">{heading}</div>
      {children}
    </>
  );
}
