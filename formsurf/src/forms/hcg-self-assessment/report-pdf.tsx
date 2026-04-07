/**
 * PDF report component for HCG Self-Assessment analysis results.
 *
 * Uses @react-pdf/renderer to generate a downloadable PDF version
 * of the analysis report. Mirrors the structure of report-component.tsx
 * but with react-pdf primitives instead of HTML/Tailwind.
 */

import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import type {
  AreaAssessment,
  HCGAnalysisReport,
  PracticeLevel,
  Priority,
  RiskCategory,
  RiskLevel,
} from "./report-schema";

// =============================================================================
// Types
// =============================================================================

type Props = {
  report: HCGAnalysisReport;
  sources: SourceDocument[];
  createdAt: string;
  t: (key: string) => string;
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

const priorityColors: Record<Priority, string> = {
  critical: colors.red,
  high: colors.pink,
  medium: colors.orange,
  low: colors.green,
};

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
    fontFamily: "Helvetica",
    color: colors.black,
  },
  // Header
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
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
    fontFamily: "Helvetica-Bold",
    marginBottom: 4,
  },
  headerOrg: {
    fontSize: 11,
    color: colors.darkGrey,
  },
  headerDate: {
    fontSize: 9,
    color: colors.midGrey,
    textAlign: "right",
  },
  separator: {
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGrey,
    marginVertical: 16,
  },
  // Sections
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 14,
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  subsectionTitle: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    marginBottom: 6,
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
    fontFamily: "Helvetica-Bold",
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
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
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
    fontFamily: "Helvetica-Bold",
    flex: 1,
    paddingRight: 8,
  },
  areaScore: {
    fontSize: 20,
    fontFamily: "Helvetica-Bold",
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
    fontFamily: "Helvetica-Bold",
    marginBottom: 2,
  },
  recDesc: {
    fontSize: 8,
    lineHeight: 1.4,
    color: colors.darkGrey,
  },
  // Risk grid
  riskGrid: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 12,
  },
  riskCard: {
    flex: 1,
    border: `1px solid ${colors.lightGrey}`,
    padding: 10,
  },
  riskCount: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginTop: 8,
  },
  riskCountItem: {
    alignItems: "center",
  },
  riskCountNumber: {
    fontSize: 18,
    fontFamily: "Helvetica-Bold",
  },
  riskCountLabel: {
    fontSize: 7,
    marginTop: 2,
  },
  // Footer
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
    <Text style={[styles.badge, { color, borderWidth: 1, borderColor: color }]}>
      {label}
    </Text>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <View>
      {items.map((item) => (
        <View key={item} style={styles.bulletItem}>
          <Text style={styles.bullet}>{"\u2022"}</Text>
          <Text style={styles.bulletText}>{item}</Text>
        </View>
      ))}
    </View>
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
        <View>
          <Text style={styles.headerLabel}>{t("reportTitle")}</Text>
          <Text style={styles.headerTitle}>{metadata.projectName}</Text>
          <Text style={styles.headerOrg}>{metadata.organizationName}</Text>
        </View>
        <View>
          <Text style={styles.headerDate}>{date}</Text>
          <Text style={styles.headerDate}>v{metadata.analysisVersion}</Text>
        </View>
      </View>
      <View style={styles.separator} />
    </View>
  );
}

function AssessmentSummary({
  data,
  t,
}: {
  data: HCGAnalysisReport["assessmentSummary"];
  t: Props["t"];
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{t("sections.assessmentSummary")}</Text>

      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text
            style={[styles.scoreText, { color: scoreColor(data.overallScore) }]}
          >
            {data.overallScore}%
          </Text>
          <Text style={styles.scoreLabel}>{t("summary.totalScore")}</Text>
        </View>

        <View style={styles.summaryCard}>
          <Badge
            label={t(`practiceLevelLabels.${data.overallLevel}`)}
            color={practiceLevelColors[data.overallLevel]}
          />
          <Text style={styles.scoreLabel}>{t("summary.overallLevel")}</Text>
        </View>
      </View>

      {data.keyStrengths.length > 0 && (
        <View style={{ marginBottom: 8 }}>
          <Text style={styles.subsectionTitle}>
            {t("summary.keyStrengths")}
          </Text>
          <BulletList items={data.keyStrengths} />
        </View>
      )}

      {data.keyGaps.length > 0 && (
        <View style={{ marginBottom: 8 }}>
          <Text style={styles.subsectionTitle}>{t("summary.keyGaps")}</Text>
          <BulletList items={data.keyGaps} />
        </View>
      )}

      <Text style={styles.paragraph}>{data.overallRecommendation}</Text>
    </View>
  );
}

function AreaAssessmentCard({
  area,
  t,
}: {
  area: AreaAssessment;
  t: Props["t"];
}) {
  return (
    <View style={styles.areaCard} wrap={false}>
      <View style={styles.areaHeader}>
        <Text style={styles.areaName}>{area.areaName}</Text>
        <Text style={[styles.areaScore, { color: scoreColor(area.score) }]}>
          {area.score}%
        </Text>
      </View>

      <View style={styles.badgeRow}>
        <Badge
          label={t(`practiceLevelLabels.${area.practiceLevel}`)}
          color={practiceLevelColors[area.practiceLevel]}
        />
        <Badge
          label={t(`riskLabels.${area.riskLevel}`)}
          color={riskLevelColors[area.riskLevel]}
        />
      </View>

      <Text style={styles.paragraph}>{area.summary}</Text>

      {area.keyObservations.length > 0 && (
        <View style={{ marginBottom: 6 }}>
          <Text style={[styles.subsectionTitle, { fontSize: 9 }]}>
            {t("areas.keyObservations")}
          </Text>
          <BulletList items={area.keyObservations} />
        </View>
      )}

      {area.recommendations.length > 0 && (
        <View>
          <Text style={[styles.subsectionTitle, { fontSize: 9 }]}>
            {t("areas.topRecommendations")}
          </Text>
          {area.recommendations.map((rec) => (
            <View
              key={rec.title}
              style={[
                styles.recommendation,
                { borderLeftColor: priorityColors[rec.priority] },
              ]}
            >
              <Text style={styles.recTitle}>
                {rec.title} ({t(`priorityLabels.${rec.priority}`)})
              </Text>
              <Text style={styles.recDesc}>{rec.description}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function RiskAssessmentSection({
  data,
  t,
}: {
  data: HCGAnalysisReport["riskAssessment"];
  t: Props["t"];
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{t("sections.riskAssessment")}</Text>

      <View style={styles.riskGrid}>
        <View style={styles.riskCard}>
          <Text style={styles.subsectionTitle}>
            {t("risk.overallRiskLevel")}
          </Text>
          <Badge
            label={t(`riskLabels.${data.overallRiskLevel}`)}
            color={riskLevelColors[data.overallRiskLevel]}
          />
          <Text style={[styles.paragraph, { marginTop: 6 }]}>
            {data.riskSummary}
          </Text>
        </View>

        <View style={styles.riskCard}>
          <Text style={styles.subsectionTitle}>
            {t("risk.riskDistribution")}
          </Text>
          <View style={styles.riskCount}>
            <View style={styles.riskCountItem}>
              <Text style={[styles.riskCountNumber, { color: colors.red }]}>
                {data.riskCount.high}
              </Text>
              <Text style={[styles.riskCountLabel, { color: colors.red }]}>
                {t("risk.matrixLabels.high")}
              </Text>
            </View>
            <View style={styles.riskCountItem}>
              <Text style={[styles.riskCountNumber, { color: colors.orange }]}>
                {data.riskCount.medium}
              </Text>
              <Text style={[styles.riskCountLabel, { color: colors.orange }]}>
                {t("risk.matrixLabels.medium")}
              </Text>
            </View>
            <View style={styles.riskCountItem}>
              <Text style={[styles.riskCountNumber, { color: colors.green }]}>
                {data.riskCount.low}
              </Text>
              <Text style={[styles.riskCountLabel, { color: colors.green }]}>
                {t("risk.matrixLabels.low")}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {data.riskCategories.map((risk: RiskCategory) => (
        <View
          key={risk.category}
          style={[styles.areaCard, { marginBottom: 6 }]}
          wrap={false}
        >
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              marginBottom: 4,
            }}
          >
            <Text style={{ fontSize: 10, fontFamily: "Helvetica-Bold" }}>
              {t(`riskCategories.${risk.category}`)}
            </Text>
            <Badge
              label={t(`riskLabels.${risk.riskLevel}`)}
              color={riskLevelColors[risk.riskLevel]}
            />
          </View>
          <Text style={[styles.paragraph, { fontSize: 8 }]}>
            {t("risk.impact")}: {t(`impactLabels.${risk.impact}`)}
          </Text>
          <Text style={styles.paragraph}>{risk.summary}</Text>
          {risk.managementStrategies.length > 0 && (
            <BulletList items={risk.managementStrategies} />
          )}
        </View>
      ))}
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
        <View key={category.category} style={{ marginBottom: 12 }}>
          <Text style={styles.subsectionTitle}>
            {t(`implementationCategories.${category.category}`)}
          </Text>
          {category.actions.map((action) => (
            <View
              key={action.title}
              style={[
                styles.recommendation,
                { borderLeftColor: priorityColors[action.priority] },
              ]}
              wrap={false}
            >
              <Text style={styles.recTitle}>
                {action.title} ({t(`priorityLabels.${action.priority}`)})
              </Text>
              <Text style={styles.recDesc}>{action.description}</Text>
              {action.relatedAreas.length > 0 && (
                <Text
                  style={{
                    fontSize: 7,
                    color: colors.midGrey,
                    marginTop: 2,
                  }}
                >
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
  if (sources.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{t("sections.references")}</Text>
      {sources.map((source) => (
        <View
          key={source.index}
          style={{ flexDirection: "row", marginBottom: 4, gap: 6 }}
          wrap={false}
        >
          <Text style={{ fontSize: 8, color: colors.midGrey, width: 16 }}>
            [{source.index + 1}]
          </Text>
          <Text style={{ fontSize: 8, color: colors.darkGrey, flex: 1 }}>
            {source.title}
            {source.mediaType === "url" ? ` — ${source.url}` : ""}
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
        <Text
          style={{
            fontSize: 9,
            color: colors.midGrey,
            fontStyle: "italic",
            marginBottom: 12,
          }}
        >
          {t("implementationIntro")}
        </Text>
        <AssessmentSummary data={report.assessmentSummary} t={t} />

        <Text style={styles.sectionTitle}>
          {t("sections.detailedOverview")}
        </Text>
        {report.areaAssessments.map((area) => (
          <AreaAssessmentCard key={area.areaNumber} area={area} t={t} />
        ))}

        <ImplementationSection
          data={report.implementationRecommendations}
          t={t}
        />
        <RiskAssessmentSection data={report.riskAssessment} t={t} />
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
