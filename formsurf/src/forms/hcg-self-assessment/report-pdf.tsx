/**
 * PDF report component for HCG Self-Assessment analysis results.
 *
 * Uses @react-pdf/renderer to generate a downloadable PDF version
 * of the analysis report. Mirrors the structure of report-component.tsx
 * but with react-pdf primitives instead of HTML/Tailwind.
 */

import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { KeepWithNext, type PdfStyle } from "@/lib/pdf/layout";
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
  // Area card
  areaCard: {
    border: `1px solid ${colors.lightGrey}`,
    padding: 12,
    marginBottom: 8,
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

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <Text style={[styles.badge, { color, borderColor: color }]}>{label}</Text>
  );
}

function BulletItem({ item }: { item: string }) {
  return (
    <View style={styles.bulletItem} wrap={false}>
      <Text style={styles.bullet}>{"\u2022"}</Text>
      <Text style={styles.bulletText}>{item}</Text>
    </View>
  );
}

/** A subsection heading bound to its first row (see `KeepWithNext`). */
function Subsection({
  title,
  titleStyle,
  style,
  children,
}: {
  title: string;
  titleStyle?: PdfStyle;
  style?: PdfStyle;
  children: ReactNode;
}) {
  return (
    <KeepWithNext
      style={style}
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
  // Written by code from the answers; a principle with none has nothing to
  // estimate a level, a risk or a score from. Reports stored before the flag
  // existed carry no flag and keep what they were generated with.
  const unanswered = area.answered === false;
  // Every question answered "not relevant": never sent to the model; says so.
  const notRelevant = area.notRelevant === true;

  return (
    <View style={styles.areaCard}>
      {/* Title, score and badges stay together, with enough of the summary
          following them to avoid an orphaned header at a page break. */}
      <View wrap={false} minPresenceAhead={60}>
        <View style={styles.areaHeader}>
          <Text style={styles.areaName}>{area.areaName}</Text>
          {!unanswered && (
            <Text style={[styles.areaScore, { color: scoreColor(area.score) }]}>
              {area.score}%
            </Text>
          )}
        </View>

        <View style={styles.badgeRow}>
          {unanswered ? (
            <Badge
              label={t(
                notRelevant ? "areas.notApplicable" : "areas.notAssessed",
              )}
              color="#6b6b6b"
            />
          ) : (
            <>
              <Badge
                label={t(`practiceLevelLabels.${area.practiceLevel}`)}
                color={practiceLevelColors[area.practiceLevel]}
              />
              <Badge
                label={t(`riskLabels.${area.riskLevel}`)}
                color={riskLevelColors[area.riskLevel]}
              />
            </>
          )}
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
        >
          {area.recommendations.map((rec) => (
            <View
              key={rec.title}
              style={[
                styles.recommendation,
                { borderLeftColor: discussionPointColor },
              ]}
              wrap={false}
            >
              <Text style={styles.recTitle}>{rec.title}</Text>
              <Text style={styles.recDesc}>{rec.description}</Text>
            </View>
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
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        {t("sections.implementationRecommendations")}
      </Text>

      {data.map((category) => (
        <View key={category.category} style={styles.implementationCategory}>
          <Text style={styles.subsectionTitle}>
            {t(`implementationCategories.${category.category}`)}
          </Text>
          {category.actions.map((action) => (
            <View
              key={action.title}
              style={[
                styles.recommendation,
                { borderLeftColor: discussionPointColor },
              ]}
              wrap={false}
            >
              <Text style={styles.recTitle}>{action.title}</Text>
              <Text style={styles.recDesc}>{action.description}</Text>
              {action.relatedAreas.length > 0 && (
                <Text style={styles.recRelatedAreas}>
                  {action.relatedAreas.join(", ")}
                </Text>
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function ReferencesSection({
  sources,
  t,
}: {
  sources: SourceDocument[];
  t: Props["t"];
}) {
  const entries = getReferenceEntries(sources);

  if (entries.length === 0) return null;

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
  return (
    <Document>
      <Page size="A4" style={styles.page}>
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

        <Text style={styles.sectionTitle}>
          {t("sections.detailedOverview")}
        </Text>
        {report.areaAssessments.map((area) => (
          <AreaAssessmentCard
            key={area.areaNumber}
            area={area}
            sources={sources}
            t={t}
          />
        ))}

        <ImplementationSection
          data={report.implementationRecommendations}
          t={t}
        />
        <ReferencesSection sources={sources} t={t} />

        <Text style={styles.disclaimer}>{t("pdf.disclaimer")}</Text>

        <Text
          style={styles.footer}
          render={({ pageNumber, totalPages }) =>
            `${pageNumber} / ${totalPages}`
          }
          fixed
        />
      </Page>
    </Document>
  );
}
