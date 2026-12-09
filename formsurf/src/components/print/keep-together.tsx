/**
 * Page-break grouping for reports, shared by every form's report component.
 *
 * Page breaks are one stylesheet rule, and only take effect when a report is
 * printed (the PDF, or the browser's own print): a heading and the content it
 * introduces share a wrapper that avoids breaking inside, so the engine moves
 * the group to the next page whole when it doesn't fit where it is.
 *
 * Chromium moves such a group even when it is taller than a page (and then
 * splits it there), so a group is a unit a reader takes in at once: a heading
 * over a few lines of text, a label over a short list, a paragraph, one card.
 * A long card then starts a fresh page, like a chapter. A whole section is
 * never one group — a heading over a list of cards is grouped with its first
 * card only (`HeadedBlocks`), and the rest follow, each card its own group.
 */

import { Children, type ReactNode } from "react";

/** A small heading-and-content group, or a self-contained block (a card). */
export const keepTogether = "break-inside-avoid";

/**
 * A heading followed by blocks: the heading and the first block form one
 * group, so the heading is never left at the foot of a page without content.
 * The other blocks follow as siblings.
 */
export function HeadedBlocks({
  heading,
  children,
}: {
  heading: ReactNode;
  children: ReactNode;
}) {
  const [first, ...rest] = Children.toArray(children);
  return (
    <>
      <div className={keepTogether}>
        {heading}
        {first}
      </div>
      {rest}
    </>
  );
}
