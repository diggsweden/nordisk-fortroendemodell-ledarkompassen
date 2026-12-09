/**
 * Pagination primitives shared by report PDF templates.
 *
 * react-pdf's break model is cruder than CSS: `wrap={false}` is the only
 * "don't split me", there is no `break-after: avoid`, and `minPresenceAhead`
 * merely reserves blank space below an element. The sharp edge is that a
 * `wrap={false}` block *taller than the content area* does not fall back to
 * splitting — it overflows and its children draw on top of each other
 * (@react-pdf/layout logs "can't wrap between pages and it's bigger than
 * available page height" when this happens).
 *
 * These helpers exist so templates express intent without re-deriving those
 * rules. They carry no visual styling: every style stays form-owned.
 */

import { type StyleSheet, View } from "@react-pdf/renderer";
import { Children, type ReactNode } from "react";

/** react-pdf's own `Style`, without importing its transitive types package. */
export type PdfStyle = Parameters<typeof StyleSheet.create>[0][string];

/**
 * Most characters of text a non-wrapping block may hold.
 *
 * react-pdf has no "keep together unless it doesn't fit" (diegomura/react-pdf
 * #2295), and a non-wrapping block taller than a page is drawn past the page
 * bottom, clipped and overlapping, usually without any warning. Text is
 * model-written and unbounded, so a block is kept together only when its
 * text is far too short to fill a page, and otherwise splits like a
 * paragraph. 2000 characters is about 20 lines of 8–9pt body text, under a
 * third of an A4 page; the longest discussion point in stored reports is
 * about 700.
 */
export const KEEP_TOGETHER_MAX_CHARS = 2000;

/** Whether a block holding these texts is short enough to keep together. */
export function fitsKeptTogether(...texts: string[]): boolean {
  return (
    texts.reduce((total, text) => total + text.length, 0) <=
    KEEP_TOGETHER_MAX_CHARS
  );
}

/**
 * Bind a header to the first row that follows it (CSS `break-after: avoid`).
 *
 * The header and first row form one non-wrapping group, so the header can
 * never be left alone at the bottom of a page; the remaining rows flow
 * normally, so a long list still splits across pages instead of overflowing.
 *
 * Only safe when the first row itself fits on a page. When it may not (see
 * `fitsKeptTogether`), pass `bindFirst={false}`: the header then flows with
 * the rows and may be left at a page bottom, which beats losing text.
 */
export function KeepWithNext({
  header,
  style,
  bindFirst = true,
  children,
}: {
  header: ReactNode;
  style?: PdfStyle;
  bindFirst?: boolean;
  children: ReactNode;
}) {
  const [firstRow, ...remainingRows] = Children.toArray(children);

  if (!bindFirst) {
    return (
      <View style={style}>
        {header}
        {firstRow}
        {remainingRows}
      </View>
    );
  }

  return (
    <View style={style}>
      <View wrap={false}>
        {header}
        {firstRow}
      </View>
      {remainingRows}
    </View>
  );
}

/**
 * Move a block to the next page rather than splitting it.
 *
 * Use only for blocks that always fit within one page — a table row, a
 * reference entry, a bullet. Anything that can grow past a page (a whole card,
 * a section, a list of unknown length) must stay wrappable. For a block of
 * unbounded text, pass `when={fitsKeptTogether(text)}`: it is kept together
 * only when short, and splits like a paragraph otherwise.
 */
export function KeepTogether({
  style,
  when = true,
  children,
}: {
  style?: PdfStyle;
  when?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={style} wrap={!when}>
      {children}
    </View>
  );
}
