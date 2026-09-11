/**
 * PDF stylesheet for the AI Risk Assessment report.
 *
 * Uses @react-pdf/renderer StyleSheet — not Tailwind.
 * Professional government/compliance document style optimized for A4 print.
 *
 * Typography: Roboto family (registered in @/lib/pdf/fonts — full Latin
 * Extended coverage, unlike the built-in WinAnsi-encoded Helvetica).
 * Scale: 10pt body, 1.6 line-height, generous margins for readability.
 */

import { StyleSheet } from "@react-pdf/renderer";

/** Standard A4 with generous margins (≈18mm each side) */
const PAGE_MARGIN = 50;

/** Color palette — print-safe neutral tones */
const colors = {
  black: "#1a1a1a",
  darkGray: "#333333",
  mediumGray: "#555555",
  // Footer and metadata text. #777777 measured 4.48 on white — a hairline
  // miss on 4.5 — and 4.07 on the #f4f4f4 panel. #6e6e6e clears both
  // (5.06 / 4.60). Note this greyscale set is not the DIGG palette; see
  // docs/ACCESSIBILITY.md on aligning the PDF with the design system.
  lightGray: "#6e6e6e",
  border: "#cccccc",
  borderLight: "#dddddd",
  accent: "#444444",
  white: "#ffffff",
};

/** Font sizes in points — based on 10pt body */
const fontSize = {
  title: 20,
  sectionTitle: 13,
  subsectionTitle: 11,
  body: 10,
  small: 9,
  footnote: 8,
};

export const styles = StyleSheet.create({
  // ── Page ───────────────────────────────────────────────────────────────
  page: {
    fontFamily: "Roboto",
    fontSize: fontSize.body,
    color: colors.black,
    paddingTop: PAGE_MARGIN,
    paddingBottom: 70,
    paddingHorizontal: PAGE_MARGIN,
    lineHeight: 1.6,
  },

  // ── Footer (fixed on every page) ──────────────────────────────────────
  // Explicit `height` is required: an absolutely-positioned View without a
  // height collapses to Yoga's "auto" sentinel (~2^37), which then propagates
  // to child coordinates and crashes pdfkit with `unsupported number`.
  footer: {
    position: "absolute",
    bottom: 30,
    left: PAGE_MARGIN,
    right: PAGE_MARGIN,
    height: 18,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    fontSize: fontSize.footnote,
    color: colors.lightGray,
    borderTopWidth: 0.5,
    borderTopColor: colors.borderLight,
    paddingTop: 8,
  },

  // ── Header (first page) ───────────────────────────────────────────────
  header: {
    marginBottom: 24,
    paddingBottom: 20,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.accent,
  },
  reportLabel: {
    fontSize: fontSize.small,
    fontFamily: "Roboto",
    fontWeight: "bold",
    color: colors.mediumGray,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 8,
  },
  reportTitle: {
    fontSize: fontSize.title,
    fontFamily: "Roboto",
    fontWeight: "bold",
    color: colors.black,
    marginBottom: 4,
    lineHeight: 1.3,
  },
  reportSubtitle: {
    fontSize: fontSize.body,
    color: colors.mediumGray,
    marginBottom: 2,
  },

  // ── Disclaimer / origin note ──────────────────────────────────────────
  disclaimer: {
    marginBottom: 24,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: "#f4f4f4",
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
  },
  disclaimerText: {
    fontSize: fontSize.small,
    color: colors.mediumGray,
    lineHeight: 1.5,
  },

  // ── Section titles ────────────────────────────────────────────────────
  sectionTitle: {
    fontSize: fontSize.sectionTitle,
    fontFamily: "Roboto",
    fontWeight: "bold",
    color: colors.black,
    marginBottom: 10,
    marginTop: 6,
    paddingBottom: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.borderLight,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  subsectionTitle: {
    fontSize: fontSize.subsectionTitle,
    fontFamily: "Roboto",
    fontWeight: "bold",
    color: colors.darkGray,
    marginBottom: 6,
    marginTop: 14,
  },

  // ── Body text ─────────────────────────────────────────────────────────
  paragraph: {
    fontSize: fontSize.body,
    color: colors.darkGray,
    marginBottom: 8,
    lineHeight: 1.6,
  },

  // ── Bullet lists ──────────────────────────────────────────────────────
  bulletItem: {
    flexDirection: "row",
    marginBottom: 3,
    paddingLeft: 4,
  },
  bulletMarker: {
    width: 14,
    fontSize: fontSize.body,
    color: colors.mediumGray,
  },
  bulletText: {
    flex: 1,
    fontSize: fontSize.body,
    color: colors.darkGray,
    lineHeight: 1.5,
  },

  // ── Labeled field (e.g., "Score: 72/100") ─────────────────────────────
  labeledField: {
    flexDirection: "row",
    marginBottom: 4,
  },
  label: {
    fontFamily: "Roboto",
    fontWeight: "bold",
    fontSize: fontSize.body,
    color: colors.darkGray,
    marginRight: 6,
  },
  value: {
    fontSize: fontSize.body,
    color: colors.darkGray,
  },

  // ── Compact block (risks, roadmap items, compliance areas) ────────────
  block: {
    marginBottom: 14,
    paddingLeft: 10,
    paddingVertical: 4,
    borderLeftWidth: 2.5,
    borderLeftColor: colors.border,
  },
  blockTitle: {
    fontFamily: "Roboto",
    fontWeight: "bold",
    fontSize: fontSize.body,
    color: colors.darkGray,
    marginBottom: 4,
  },

  // ── References ────────────────────────────────────────────────────────
  referenceItem: {
    flexDirection: "row",
    marginBottom: 6,
  },
  referenceIndex: {
    width: 24,
    fontSize: fontSize.small,
    color: colors.mediumGray,
    fontFamily: "Roboto",
    fontWeight: "bold",
  },
  referenceContent: {
    flex: 1,
  },
  referenceTitle: {
    fontSize: fontSize.small,
    color: colors.darkGray,
    fontFamily: "Roboto",
    fontWeight: "bold",
  },
  referenceUrl: {
    fontSize: fontSize.footnote,
    color: colors.mediumGray,
    marginTop: 1,
  },

  // ── Section footnotes ─────────────────────────────────────────────────
  footnoteBlock: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 0.5,
    borderTopColor: colors.borderLight,
  },

  // ── Separator between major sections ──────────────────────────────────
  separator: {
    marginVertical: 20,
  },

  // ── Small metadata text ───────────────────────────────────────────────
  meta: {
    fontSize: fontSize.small,
    color: colors.lightGray,
  },
});
