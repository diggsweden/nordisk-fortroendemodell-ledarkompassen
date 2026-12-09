/**
 * PDF report component for HCG Self-Assessment analysis results.
 *
 * Uses @react-pdf/renderer to generate a downloadable PDF version
 * of the analysis report. Mirrors the structure of report-component.tsx
 * but with react-pdf primitives instead of HTML/Tailwind.
 *
 * A PDF cannot collapse sections, so it stands in for the web accordion
 * with navigation: an overview table of every area (the accordion's collapsed
 * state) whose rows link to the area, a bookmark outline the viewer opens
 * beside the document, and each area starting on a page of its own with a
 * link back to the overview.
 */

import {
  Document,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import {
  fitsKeptTogether,
  KeepTogether,
  KeepWithNext,
  type PdfStyle,
} from "@/lib/pdf/layout";
import { getAreaSourceEntries, getReferenceEntries } from "./citation-utils";
import type {
  AreaAssessment,
  HCGAnalysisReport,
  PracticeLevel,
  RiskLevel,
} from "./report-schema";
import { HCG_REPORT_VERSION } from "./report-schema";

// =============================================================================
// Types
// =============================================================================

type Props = {
  report: HCGAnalysisReport;
  sources: SourceDocument[];
  createdAt: string;
  /** Values fill an ICU message ("… {answered} av {total} områden …"). */
  t: (key: string, values?: Record<string, string | number>) => string;
};

// =============================================================================
// Color Tokens
// =============================================================================

const colors = {
  black: "#1a1a1a",
  darkGrey: "#4a4a4a",
  midGrey: "#6b6b6b",
  lightGrey: "#e5e5e5",
  background: "#f9f9f9",
  white: "#ffffff",
  green: "#2d7d46",
  orange: "#c27200",
  pink: "#b5446e",
  red: "#c0392b",
};

const practiceLevelColors: Record<PracticeLevel, string> = {
  early: colors.red,
  partial: colors.orange,
  moderate: colors.midGrey,
  advanced: colors.green,
};

const riskLevelColors: Record<RiskLevel, string> = {
  low: colors.green,
  "low-medium": colors.midGrey,
  medium: colors.orange,
  high: colors.red,
};

/** Discussion points carry no priority, so every point gets the same neutral rail. */
const discussionPointColor = colors.midGrey;

function scoreColor(score: number): string {
  if (score >= 80) return colors.green;
  if (score >= 60) return colors.orange;
  if (score >= 40) return colors.pink;
  return colors.red;
}

// =============================================================================
// Styles
// =============================================================================

const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 10,
    fontFamily: "Roboto",
    color: colors.black,
  },
  // Header
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  // Title column shrinks and wraps instead of running under the date column.
  headerMain: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    paddingRight: 16,
  },
  // Date column keeps its width so the title has a boundary to wrap against.
  headerMeta: {
    flexGrow: 0,
    flexShrink: 0,
    width: 90,
  },
  headerLabel: {
    fontSize: 8,
    color: colors.midGrey,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: "Roboto",
    fontWeight: "bold",
  },
  headerDate: {
    fontSize: 9,
    color: colors.midGrey,
    textAlign: "right",
  },
  separator: {
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGrey,
    marginTop: 16,
    marginBottom: 24,
  },
  // Sections
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 14,
    fontFamily: "Roboto",
    fontWeight: "bold",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  subsectionTitle: {
    fontSize: 12,
    fontFamily: "Roboto",
    fontWeight: "bold",
    marginBottom: 6,
  },
  // Subsection headings inside an area card sit a level down from the
  // report-level ones.
  areaSubsectionTitle: {
    fontSize: 9,
    fontFamily: "Roboto",
    fontWeight: "bold",
    marginBottom: 6,
  },
  intro: {
    fontSize: 9,
    color: colors.midGrey,
    fontStyle: "italic",
    marginBottom: 12,
  },
  summarySubsection: {
    marginBottom: 8,
  },
  areaObservations: {
    marginBottom: 6,
  },
  areaSources: {
    marginTop: 6,
  },
  implementationCategory: {
    marginBottom: 12,
  },
  paragraph: {
    fontSize: 10,
    lineHeight: 1.5,
    color: colors.darkGrey,
    marginBottom: 8,
  },
  // Summary cards row
  summaryRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 12,
  },
  summaryCard: {
    flex: 1,
    border: `1px solid ${colors.lightGrey}`,
    padding: 12,
    alignItems: "center",
  },
  scoreText: {
    fontSize: 28,
    fontFamily: "Roboto",
    fontWeight: "bold",
  },
  scoreLabel: {
    fontSize: 8,
    color: colors.darkGrey,
    marginTop: 4,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 2,
    borderWidth: 1,
    fontSize: 9,
    fontFamily: "Roboto",
    fontWeight: "bold",
  },
  // Lists
  bulletItem: {
    flexDirection: "row",
    marginBottom: 4,
    paddingRight: 12,
  },
  bullet: {
    width: 10,
    color: colors.midGrey,
  },
  bulletText: {
    flex: 1,
    fontSize: 9,
    lineHeight: 1.4,
    color: colors.darkGrey,
  },
  areaHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  areaName: {
    fontSize: 11,
    fontFamily: "Roboto",
    fontWeight: "bold",
    flex: 1,
    paddingRight: 8,
  },
  areaScore: {
    fontSize: 20,
    fontFamily: "Roboto",
    fontWeight: "bold",
    textAlign: "right",
  },
  badgeRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 8,
  },
  // Recommendation
  recommendation: {
    borderLeftWidth: 3,
    paddingLeft: 8,
    paddingVertical: 4,
    marginBottom: 6,
  },
  recTitle: {
    fontSize: 9,
    fontFamily: "Roboto",
    fontWeight: "bold",
    marginBottom: 2,
  },
  recDesc: {
    fontSize: 8,
    lineHeight: 1.4,
    color: colors.darkGrey,
  },
  recRelatedAreas: {
    fontSize: 7,
    color: colors.midGrey,
    marginTop: 2,
  },
  // Area overview table
  overviewHeaderRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGrey,
    paddingBottom: 4,
  },
  overviewHeaderCell: {
    fontSize: 7,
    color: colors.midGrey,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  overviewRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGrey,
    color: colors.black,
    textDecoration: "none",
  },
  overviewName: {
    flex: 1,
    paddingRight: 8,
    fontSize: 9,
    fontFamily: "Roboto",
    fontWeight: "bold",
  },
  overviewBadges: {
    width: 180,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  overviewScore: {
    width: 40,
    textAlign: "right",
    fontSize: 11,
    fontFamily: "Roboto",
    fontWeight: "bold",
  },
  smallBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 2,
    borderWidth: 1,
    fontSize: 7,
    fontFamily: "Roboto",
    fontWeight: "bold",
  },
  backLink: {
    alignSelf: "flex-end",
    fontSize: 7,
    color: colors.midGrey,
    textDecoration: "underline",
    marginBottom: 6,
  },
  // References
  referenceRow: {
    flexDirection: "row",
    marginBottom: 4,
    gap: 6,
  },
  referenceIndex: {
    fontSize: 8,
    color: colors.midGrey,
    width: 16,
  },
  referenceText: {
    fontSize: 8,
    color: colors.darkGrey,
    flex: 1,
  },
  // Footer
  // If this ever becomes a <View> with children, give it an explicit `height`:
  // an absolutely-positioned View without one collapses to Yoga's "auto"
  // sentinel (~2^37), which propagates into child coordinates and crashes
  // pdfkit with `unsupported number`. A bare <Text> is unaffected.
  footer: {
    position: "absolute",
    bottom: 24,
    left: 40,
    right: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
    color: colors.midGrey,
  },
  disclaimer: {
    fontSize: 7,
    color: colors.midGrey,
    lineHeight: 1.4,
    marginTop: 20,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.lightGrey,
  },
});

// =============================================================================
// Helper Components
// =============================================================================

function Badge({
  label,
  color,
  small = false,
}: {
  label: string;
  color: string;
  small?: boolean;
}) {
  return (
    <Text
      style={[
        small ? styles.smallBadge : styles.badge,
        { color, borderColor: color },
      ]}
    >
      {label}
    </Text>
  );
}

/** Named destination of the overview table, target of every back link. */
const OVERVIEW_ID = "overview";

/** Named destination of one area card, target of its overview row. */
const areaId = (area: AreaAssessment) => `area-${area.areaNumber}`;

/** Badges for an area's level and risk, or why it has none. */
function AreaBadges({
  area,
  small,
  t,
}: {
  area: AreaAssessment;
  small?: boolean;
  t: Props["t"];
}) {
  // `answered` is written by code from the answers; a principle with none has
  // nothing to estimate a level, a risk or a score from. Reports stored
  // before the flag existed carry no flag and keep what they were generated
  // with. Every question answered "not relevant": never sent to the model.
  if (area.answered === false) {
    return (
      <Badge
        small={small}
        label={t(
          area.notRelevant === true
            ? "areas.notApplicable"
            : "areas.notAssessed",
        )}
        color={colors.midGrey}
      />
    );
  }

  return (
    <>
      <Badge
        small={small}
        label={t(`practiceLevelLabels.${area.practiceLevel}`)}
        color={practiceLevelColors[area.practiceLevel]}
      />
      <Badge
        small={small}
        label={t(`riskLabels.${area.riskLevel}`)}
        color={riskLevelColors[area.riskLevel]}
      />
    </>
  );
}

function BulletItem({ item }: { item: string }) {
  return (
    <KeepTogether style={styles.bulletItem} when={fitsKeptTogether(item)}>
      <Text style={styles.bullet}>{"\u2022"}</Text>
      <Text style={styles.bulletText}>{item}</Text>
    </KeepTogether>
  );
}

/** One discussion point: a title and its description, kept together when short. */
function DiscussionPoint({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <KeepTogether
      style={{
        ...styles.recommendation,
        borderLeftColor: discussionPointColor,
      }}
      when={fitsKeptTogether(title, description)}
    >
      <Text style={styles.recTitle}>{title}</Text>
      <Text style={styles.recDesc}>{description}</Text>
      {children}
    </KeepTogether>
  );
}

/**
 * A subsection heading bound to its first row (see `KeepWithNext`), unless
 * `bindFirst` says that row may be too long to share a page with it.
 */
function Subsection({
  title,
  titleStyle,
  style,
  bindFirst,
  children,
}: {
  title: string;
  titleStyle?: PdfStyle;
  style?: PdfStyle;
  bindFirst?: boolean;
  children: ReactNode;
}) {
  return (
    <KeepWithNext
      style={style}
      bindFirst={bindFirst}
      header={<Text style={titleStyle ?? styles.subsectionTitle}>{title}</Text>}
    >
      {children}
    </KeepWithNext>
  );
}

// =============================================================================
// Report Sections
// =============================================================================

function ReportHeader({
  metadata,
  createdAt,
  t,
}: {
  metadata: HCGAnalysisReport["metadata"];
  createdAt: string;
  t: Props["t"];
}) {
  const date = new Date(createdAt).toISOString().split("T")[0];

  return (
    <View>
      <View style={styles.headerRow}>
        <View style={styles.headerMain}>
          <Text style={styles.headerLabel}>{t("reportTitle")}</Text>
          <Text style={styles.headerTitle}>{metadata.projectName}</Text>
        </View>
        <View style={styles.headerMeta}>
          <Text style={styles.headerDate}>{date}</Text>
          <Text style={styles.headerDate}>v{HCG_REPORT_VERSION}</Text>
        </View>
      </View>
      <View style={styles.separator} />
    </View>
  );
}

function AssessmentSummary({
  data,
  coverage,
  t,
}: {
  data: HCGAnalysisReport["assessmentSummary"];
  /** How many principles the respondents answered, of how many in the form. */
  coverage: { answered: number; total: number };
  t: Props["t"];
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{t("sections.assessmentSummary")}</Text>

      {coverage.answered === 0 ? (
        // Nothing was answered: there is no total to estimate from.
        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Badge label={t("areas.notAssessed")} color="#6b6b6b" />
            <Text style={styles.scoreLabel}>{t("summary.totalScore")}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text
              style={[
                styles.scoreText,
                { color: scoreColor(data.overallScore) },
              ]}
            >
              {data.overallScore}%
            </Text>
            <Text style={styles.scoreLabel}>{t("summary.totalScore")}</Text>
            {coverage.answered < coverage.total && (
              <Text style={styles.scoreLabel}>
                {t("summary.coverage", coverage)}
              </Text>
            )}
          </View>

          <View style={styles.summaryCard}>
            <Badge
              label={t(`practiceLevelLabels.${data.overallLevel}`)}
              color={practiceLevelColors[data.overallLevel]}
            />
            <Text style={styles.scoreLabel}>{t("summary.overallLevel")}</Text>
          </View>
        </View>
      )}

      {data.keyStrengths.length > 0 && (
        <Subsection
          title={t("summary.keyStrengths")}
          style={styles.summarySubsection}
          bindFirst={fitsKeptTogether(data.keyStrengths[0])}
        >
          {data.keyStrengths.map((item) => (
            <BulletItem key={item} item={item} />
          ))}
        </Subsection>
      )}

      {data.keyGaps.length > 0 && (
        <Subsection
          title={t("summary.keyGaps")}
          style={styles.summarySubsection}
          bindFirst={fitsKeptTogether(data.keyGaps[0])}
        >
          {data.keyGaps.map((item) => (
            <BulletItem key={item} item={item} />
          ))}
        </Subsection>
      )}

      <Text style={styles.paragraph}>{data.overallRecommendation}</Text>
    </View>
  );
}

function AreaOverview({
  areas,
  t,
}: {
  areas: AreaAssessment[];
  t: Props["t"];
}) {
  const rows = areas.map((area) => (
    <Link
      key={area.areaNumber}
      src={`#${areaId(area)}`}
      style={styles.overviewRow}
    >
      <Text style={styles.overviewName}>{area.areaName}</Text>
      <View style={styles.overviewBadges}>
        <AreaBadges area={area} small t={t} />
      </View>
      <Text style={[styles.overviewScore, { color: scoreColor(area.score) }]}>
        {area.answered === false ? "" : `${area.score}%`}
      </Text>
    </Link>
  ));

  return (
    // One short row per area (eight in this form): the table always fits on
    // its page, so it never splits.
    <View style={styles.section} id={OVERVIEW_ID} wrap={false}>
      <Text style={styles.sectionTitle}>{t("sections.detailedOverview")}</Text>
      <View style={styles.overviewHeaderRow}>
        <Text style={[styles.overviewHeaderCell, { flex: 1 }]}>
          {t("pdf.overviewArea")}
        </Text>
        <Text
          style={[styles.overviewHeaderCell, { width: 40, textAlign: "right" }]}
        >
          {t("areas.score")}
        </Text>
      </View>
      {rows}
    </View>
  );
}

function AreaAssessmentCard({
  area,
  sources,
  t,
}: {
  area: AreaAssessment;
  sources: SourceDocument[];
  t: Props["t"];
}) {
  const sourceEntries = getAreaSourceEntries(sources, area.areaNumber);
  const unanswered = area.answered === false;
  // Every question answered "not relevant": never sent to the model; says so.
  const notRelevant = area.notRelevant === true;

  return (
    // No bordered card: each area fills its own page(s), so the page is the
    // card. A padded box would leave its bottom padding as an empty fragment
    // on a page of its own whenever the content just overflows.
    <View>
      {/* Title, score and badges stay together, with enough of the summary
          following them to avoid an orphaned header at a page break. The
          group never splits, so it carries the link target: it lands exactly
          once, on the area's first page. */}
      <View wrap={false} minPresenceAhead={60} id={areaId(area)}>
        <Link src={`#${OVERVIEW_ID}`} style={styles.backLink}>
          {t("pdf.backToOverview")}
        </Link>
        <View style={styles.areaHeader}>
          <Text style={styles.areaName}>{area.areaName}</Text>
          {!unanswered && (
            <Text style={[styles.areaScore, { color: scoreColor(area.score) }]}>
              {area.score}%
            </Text>
          )}
        </View>

        <View style={styles.badgeRow}>
          <AreaBadges area={area} t={t} />
        </View>
      </View>

      <Text style={styles.paragraph}>
        {notRelevant ? t("areas.notApplicableText") : area.summary}
      </Text>

      {area.keyObservations.length > 0 && (
        <Subsection
          title={t("areas.keyObservations")}
          titleStyle={styles.areaSubsectionTitle}
          style={styles.areaObservations}
          bindFirst={fitsKeptTogether(area.keyObservations[0])}
        >
          {area.keyObservations.map((item) => (
            <BulletItem key={item} item={item} />
          ))}
        </Subsection>
      )}

      {area.recommendations.length > 0 && (
        <Subsection
          title={t("areas.topRecommendations")}
          titleStyle={styles.areaSubsectionTitle}
          bindFirst={fitsKeptTogether(
            area.recommendations[0].title,
            area.recommendations[0].description,
          )}
        >
          {area.recommendations.map((rec) => (
            <DiscussionPoint
              key={rec.title}
              title={rec.title}
              description={rec.description}
            />
          ))}
        </Subsection>
      )}

      {sourceEntries !== null && (
        <Subsection
          title={t("areas.sourcesTitle")}
          titleStyle={styles.areaSubsectionTitle}
          style={styles.areaSources}
        >
          {sourceEntries.length === 0 ? (
            <Text style={styles.recDesc}>{t("areas.sourcesEmpty")}</Text>
          ) : (
            sourceEntries.map((entry) => (
              <Text key={entry.docKey} style={styles.recDesc}>
                • {entry.title}
                {entry.link ? ` — ${entry.link}` : ""}
              </Text>
            ))
          )}
        </Subsection>
      )}
    </View>
  );
}

function ImplementationSection({
  data,
  t,
}: {
  data: HCGAnalysisReport["implementationRecommendations"];
  t: Props["t"];
}) {
  if (data.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        {t("sections.implementationRecommendations")}
      </Text>

      {data.map((category) => (
        <Subsection
          key={category.category}
          title={t(`implementationCategories.${category.category}`)}
          style={styles.implementationCategory}
          bindFirst={
            category.actions.length === 0 ||
            fitsKeptTogether(
              category.actions[0].title,
              category.actions[0].description,
            )
          }
        >
          {category.actions.map((action) => (
            <DiscussionPoint
              key={action.title}
              title={action.title}
              description={action.description}
            >
              {action.relatedAreas.length > 0 && (
                <Text style={styles.recRelatedAreas}>
                  {action.relatedAreas.join(", ")}
                </Text>
              )}
            </DiscussionPoint>
          ))}
        </Subsection>
      ))}
    </View>
  );
}

function ReferencesSection({
  entries,
  t,
}: {
  entries: ReturnType<typeof getReferenceEntries>;
  t: Props["t"];
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{t("sections.references")}</Text>
      {entries.map((entry, entryIndex) => (
        <View key={entry.docKey} style={styles.referenceRow} wrap={false}>
          <Text style={styles.referenceIndex}>[{entryIndex + 1}]</Text>
          <Text style={styles.referenceText}>
            {entry.title}
            {entry.link ? ` — ${entry.link}` : ""}
          </Text>
        </View>
      ))}
    </View>
  );
}

// =============================================================================
// Main PDF Component
// =============================================================================

export function AnalysisReportPDF({ report, sources, createdAt, t }: Props) {
  const referenceEntries = getReferenceEntries(sources);
  const hasReferences = referenceEntries.length > 0;
  const hasImplementation = report.implementationRecommendations.length > 0;
  // Closes the last page, whichever section that is.
  const disclaimer = (
    <Text style={styles.disclaimer}>{t("pdf.disclaimer")}</Text>
  );

  return (
    // Opens with the bookmark outline showing, the closest a PDF gets to the
    // web report's collapsible areas.
    <Document
      title={`${report.metadata.projectName} — ${t("reportTitle")}`}
      pageMode="useOutlines"
    >
      <ReportPage bookmark={t("sections.assessmentSummary")}>
        <ReportHeader metadata={report.metadata} createdAt={createdAt} t={t} />
        <Text style={styles.intro}>{t("implementationIntro")}</Text>
        <AssessmentSummary
          data={report.assessmentSummary}
          coverage={{
            answered: report.areaAssessments.filter(
              (area) => area.answered !== false,
            ).length,
            total: report.areaAssessments.length,
          }}
          t={t}
        />
      </ReportPage>

      <ReportPage bookmark={t("sections.detailedOverview")}>
        <AreaOverview areas={report.areaAssessments} t={t} />
      </ReportPage>

      {report.areaAssessments.map((area) => (
        <ReportPage key={area.areaNumber} bookmark={area.areaName}>
          <AreaAssessmentCard area={area} sources={sources} t={t} />
        </ReportPage>
      ))}

      {(hasImplementation || !hasReferences) && (
        <ReportPage
          bookmark={
            hasImplementation
              ? t("sections.implementationRecommendations")
              : undefined
          }
        >
          <ImplementationSection
            data={report.implementationRecommendations}
            t={t}
          />
          {!hasReferences && disclaimer}
        </ReportPage>
      )}

      {hasReferences && (
        <ReportPage bookmark={t("sections.references")}>
          <ReferencesSection entries={referenceEntries} t={t} />
          {disclaimer}
        </ReportPage>
      )}
    </Document>
  );
}

/**
 * One section of the report, starting on a page of its own.
 *
 * Every section is its own <Page> rather than a `break` inside one page: a
 * `break` inside a nested View made react-pdf stack several areas on top of
 * each other on one page. It is also the one place react-pdf's types accept a
 * bookmark, and a page's bookmark points at its first page only, where the
 * section starts. The outline is flat for the same reason: bookmarks nest by
 * element tree, and the sections are sibling pages.
 */
function ReportPage({
  bookmark,
  children,
}: {
  bookmark?: string;
  children: ReactNode;
}) {
  return (
    <Page size="A4" style={styles.page} bookmark={bookmark}>
      {children}
      <PageFooter />
    </Page>
  );
}

function PageFooter() {
  return (
    <Text
      style={styles.footer}
      render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
      fixed
    />
  );
}
