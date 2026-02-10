/**
 * PDF stylesheet for the AI Risk Assessment report.
 *
 * Uses @react-pdf/renderer StyleSheet — not Tailwind.
 * Clean, professional government document style.
 */

import { StyleSheet } from "@react-pdf/renderer";

/** Standard A4 with comfortable margins */
const PAGE_MARGIN = 50;

/** Color palette — neutral tones for print */
const colors = {
  black: "#1a1a1a",
  darkGray: "#333333",
  mediumGray: "#666666",
  lightGray: "#999999",
  border: "#dddddd",
  background: "#f5f5f5",
  white: "#ffffff",
};

/** Font sizes in points */
const fontSize = {
  title: 18,
  sectionTitle: 14,
  subsectionTitle: 12,
  body: 10,
  small: 9,
  footnote: 8,
};

export const styles = StyleSheet.create({
  // Page
  page: {
    fontFamily: "Helvetica",
    fontSize: fontSize.body,
    color: colors.black,
    paddingTop: PAGE_MARGIN,
    paddingBottom: 70, // Extra space for footer
    paddingHorizontal: PAGE_MARGIN,
    lineHeight: 1.5,
  },

  // Footer
  footer: {
    position: "absolute",
    bottom: 30,
    left: PAGE_MARGIN,
    right: PAGE_MARGIN,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: fontSize.footnote,
    color: colors.lightGray,
    borderTopWidth: 0.5,
    borderTopColor: colors.border,
    paddingTop: 8,
  },

  // Header (first page)
  header: {
    marginBottom: 30,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 20,
  },
  reportTitle: {
    fontSize: fontSize.title,
    fontFamily: "Helvetica-Bold",
    color: colors.black,
    marginBottom: 4,
  },
  reportSubtitle: {
    fontSize: fontSize.body,
    color: colors.mediumGray,
    marginBottom: 2,
  },

  // Section titles
  sectionTitle: {
    fontSize: fontSize.sectionTitle,
    fontFamily: "Helvetica-Bold",
    color: colors.black,
    marginBottom: 12,
    marginTop: 4,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  subsectionTitle: {
    fontSize: fontSize.subsectionTitle,
    fontFamily: "Helvetica-Bold",
    color: colors.darkGray,
    marginBottom: 8,
    marginTop: 16,
  },

  // Body text
  paragraph: {
    fontSize: fontSize.body,
    color: colors.darkGray,
    marginBottom: 8,
    lineHeight: 1.6,
  },

  // Bullet lists
  bulletItem: {
    flexDirection: "row",
    marginBottom: 4,
    paddingLeft: 8,
  },
  bulletMarker: {
    width: 12,
    fontSize: fontSize.body,
    color: colors.mediumGray,
  },
  bulletText: {
    flex: 1,
    fontSize: fontSize.body,
    color: colors.darkGray,
    lineHeight: 1.5,
  },

  // Labeled field (e.g., "Score: 72/100")
  labeledField: {
    flexDirection: "row",
    marginBottom: 4,
  },
  label: {
    fontFamily: "Helvetica-Bold",
    fontSize: fontSize.body,
    color: colors.darkGray,
    marginRight: 6,
  },
  value: {
    fontSize: fontSize.body,
    color: colors.darkGray,
  },

  // Compact block (used for risks, roadmap items)
  block: {
    marginBottom: 12,
    paddingLeft: 8,
    borderLeftWidth: 2,
    borderLeftColor: colors.border,
  },
  blockTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: fontSize.body,
    color: colors.darkGray,
    marginBottom: 4,
  },

  // References
  referenceItem: {
    flexDirection: "row",
    marginBottom: 6,
  },
  referenceIndex: {
    width: 24,
    fontSize: fontSize.small,
    color: colors.mediumGray,
    fontFamily: "Helvetica-Bold",
  },
  referenceContent: {
    flex: 1,
  },
  referenceTitle: {
    fontSize: fontSize.small,
    color: colors.darkGray,
    fontFamily: "Helvetica-Bold",
  },
  referenceUrl: {
    fontSize: fontSize.footnote,
    color: colors.lightGray,
    marginTop: 2,
  },

  // Inline citation marker
  citation: {
    fontSize: fontSize.footnote,
    color: colors.mediumGray,
    verticalAlign: "super",
  },

  // Separator between sections
  separator: {
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
    marginVertical: 16,
  },

  // Small metadata text
  meta: {
    fontSize: fontSize.small,
    color: colors.lightGray,
  },
});
