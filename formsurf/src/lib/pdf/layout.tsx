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
 * Bind a header to the first row that follows it (CSS `break-after: avoid`).
 *
 * The header and first row form one non-wrapping group, so the header can
 * never be left alone at the bottom of a page; the remaining rows flow
 * normally, so a long list still splits across pages instead of overflowing.
 *
 * Only safe when the first row itself fits on a page — pass a bounded row
 * (a list item, a short line), not an unbounded paragraph.
 */
export function KeepWithNext({
  header,
  style,
  children,
}: {
  header: ReactNode;
  style?: PdfStyle;
  children: ReactNode;
}) {
  const [firstRow, ...remainingRows] = Children.toArray(children);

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
 * a section, a list of unknown length) must stay wrappable.
 */
export function KeepTogether({
  style,
  children,
}: {
  style?: PdfStyle;
  children: ReactNode;
}) {
  return (
    <View style={style} wrap={false}>
      {children}
    </View>
  );
}
