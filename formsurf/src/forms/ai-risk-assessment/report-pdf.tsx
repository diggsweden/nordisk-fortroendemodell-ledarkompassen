/**
 * PDF document component for AI Risk Assessment analysis report.
 *
 * Uses @react-pdf/renderer to generate a clean, professional A4 document.
 * Renders the same AnalysisReport data as the web component but optimized
 * for print: no colors, no badges, text-focused layout.
 */

import { Document, Link, Page, Text, View } from "@react-pdf/renderer";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import {
  formatSource,
  getAllSourcesForReferences,
  resolveCitations,
} from "./citation-utils";
import { styles } from "./report-pdf-styles";
import type {
  AnalysisReport,
  Citation,
  ComplianceArea,
  RoadmapItem,
} from "./report-schema";

// =============================================================================
// Types
// =============================================================================

type Props = {
  report: AnalysisReport;
  sources: SourceDocument[];
  createdAt: string;
  /** Translations object — flat key-value from the "report" namespace */
  t: (key: string) => string;
};

// =============================================================================
// Primitives
// =============================================================================

function Footer({ t }: { t: (key: string) => string }) {
  return (
    <View style={styles.footer} fixed>
      <Text>Nordisk förtroendemodell — dataportal.se</Text>
      <Text
        render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
      />
    </View>
  );
}

function SectionTitle({ children }: { children: string }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

function SubsectionTitle({ children }: { children: string }) {
  return <Text style={styles.subsectionTitle}>{children}</Text>;
}

function Paragraph({ children }: { children: string }) {
  return <Text style={styles.paragraph}>{children}</Text>;
}

function BulletList({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <View>
      {items.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static list
        <View key={i} style={styles.bulletItem}>
          <Text style={styles.bulletMarker}>•</Text>
          <Text style={styles.bulletText}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

function LabeledField({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.labeledField}>
      <Text style={styles.label}>{label}:</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function CitationMarkers({ citations }: { citations: Citation[] | undefined }) {
  if (!citations || citations.length === 0) return null;
  const allIndexes = citations.flatMap((c) => c.indexes);
  const uniqueIndexes = [...new Set(allIndexes)].sort((a, b) => a - b);
  const text = uniqueIndexes.map((i) => `[${i + 1}]`).join("");
  return <Text style={styles.citation}> {text}</Text>;
}

function SectionFootnotes({
  citations,
  sources,
  t,
}: {
  citations: Citation[] | undefined;
  sources: SourceDocument[];
  t: (key: string) => string;
}) {
  const resolved = resolveCitations(citations, sources);
  if (resolved.length === 0) return null;

  return (
    <View
      style={{
        marginTop: 8,
        paddingTop: 6,
        borderTopWidth: 0.5,
        borderTopColor: "#dddddd",
      }}
    >
      <Text style={styles.meta}>{t("citations.references")}</Text>
      {resolved.map((citation, i) => {
        const uniqueTitles = [...new Set(citation.sources.map((s) => s.title))];
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: static list
          <View key={i} style={{ flexDirection: "row", marginTop: 3 }}>
            <Text style={styles.referenceIndex}>
              {citation.sources.map((s) => `[${s.index + 1}]`).join(" ")}
            </Text>
            <View style={styles.referenceContent}>
              <Text style={styles.meta}>{uniqueTitles.join(", ")}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// =============================================================================
// Section Components
// =============================================================================

function ReportHeader({
  metadata,
  createdAt,
  t,
}: {
  metadata: AnalysisReport["metadata"];
  createdAt: string;
  t: (key: string) => string;
}) {
  const date = new Date(createdAt);
  const dateStr = date.toLocaleDateString("sv-SE", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <View style={styles.header}>
      <Text style={styles.reportSubtitle}>{t("reportTitle")}</Text>
      <Text style={styles.reportTitle}>{metadata.aiSystemName}</Text>
      <Text style={styles.reportSubtitle}>{metadata.organizationName}</Text>
      <Text style={styles.meta}>
        {dateStr} — v{metadata.analysisVersion}
      </Text>
    </View>
  );
}

function ExecutiveSummarySection({
  data,
  sources,
  t,
}: {
  data: AnalysisReport["executiveSummary"];
  sources: SourceDocument[];
  t: (key: string) => string;
}) {
  return (
    <View>
      <SectionTitle>{t("sections.executiveSummary")}</SectionTitle>
      <LabeledField
        label={t("executiveSummary.overallScore")}
        value={`${data.overallScore}/100`}
      />
      <LabeledField
        label={t("executiveSummary.complianceLevel")}
        value={t(`statusLabels.${data.complianceLevel}`)}
      />

      <SubsectionTitle>{t("executiveSummary.keyStrengths")}</SubsectionTitle>
      <BulletList items={data.keyStrengths} />

      {data.criticalGaps.length > 0 && (
        <>
          <SubsectionTitle>
            {t("executiveSummary.criticalGaps")}
          </SubsectionTitle>
          <BulletList items={data.criticalGaps} />
        </>
      )}

      <Paragraph>{data.recommendationSummary}</Paragraph>
      <SectionFootnotes citations={data.citations} sources={sources} t={t} />
    </View>
  );
}

function RegulatorySection({
  data,
  t,
}: {
  data: AnalysisReport["regulatoryAlignment"];
  t: (key: string) => string;
}) {
  const { euAiAct, gdprCompliance, nationalRegulations } = data;

  return (
    <View>
      <SectionTitle>{t("sections.regulatoryAlignment")}</SectionTitle>

      <SubsectionTitle>{t("regulatory.euAiActClassification")}</SubsectionTitle>
      <LabeledField
        label={t("regulatory.riskSuffix")}
        value={
          euAiAct.riskCategory.charAt(0).toUpperCase() +
          euAiAct.riskCategory.slice(1)
        }
      />
      <Paragraph>{euAiAct.explanation}</Paragraph>
      {euAiAct.requirements.length > 0 && (
        <>
          <Text style={styles.label}>
            {t("regulatory.applicableRequirements")}:
          </Text>
          <BulletList items={euAiAct.requirements} />
        </>
      )}
      {euAiAct.prohibitions.length > 0 && (
        <>
          <Text style={styles.label}>
            {t("regulatory.potentialProhibitions")}:
          </Text>
          <BulletList items={euAiAct.prohibitions} />
        </>
      )}

      <SubsectionTitle>{t("regulatory.gdprCompliance")}</SubsectionTitle>
      <LabeledField
        label={t("compliance.score")}
        value={`${gdprCompliance.score}/100`}
      />
      <LabeledField
        label={t("executiveSummary.complianceLevel")}
        value={t(`statusLabels.${gdprCompliance.status}`)}
      />
      {gdprCompliance.keyIssues.length > 0 && (
        <>
          <Text style={styles.label}>{t("regulatory.keyIssues")}:</Text>
          <BulletList items={gdprCompliance.keyIssues} />
        </>
      )}

      {nationalRegulations.length > 0 && (
        <>
          <SubsectionTitle>
            {t("regulatory.nationalRegulations")}
          </SubsectionTitle>
          <BulletList items={nationalRegulations} />
        </>
      )}
    </View>
  );
}

function ComplianceAreasSection({
  areas,
  sources,
  t,
}: {
  areas: ComplianceArea[];
  sources: SourceDocument[];
  t: (key: string) => string;
}) {
  return (
    <View>
      <SectionTitle>{t("sections.complianceAnalysis")}</SectionTitle>
      {areas.map((area) => (
        <View key={area.area} style={styles.block} wrap={false}>
          <View style={styles.labeledField}>
            <Text style={styles.blockTitle}>{area.area}</Text>
            <Text style={styles.meta}>
              {"  "}
              {area.score}/100 — {t(`statusLabels.${area.status}`)} —{" "}
              {t(`riskLabels.${area.riskLevel}`)}
            </Text>
          </View>
          <Paragraph>{area.summary}</Paragraph>
          {area.keyFindings.length > 0 && (
            <>
              <Text style={styles.label}>{t("compliance.keyFindings")}:</Text>
              <BulletList items={area.keyFindings} />
            </>
          )}
          {area.regulatoryReferences.length > 0 && (
            <Text style={styles.meta}>
              {t("compliance.regulatoryReferences")}:{" "}
              {area.regulatoryReferences.join(" • ")}
            </Text>
          )}
          <SectionFootnotes
            citations={area.citations}
            sources={sources}
            t={t}
          />
        </View>
      ))}
    </View>
  );
}

function RiskSection({
  data,
  sources,
  t,
}: {
  data: AnalysisReport["riskAssessment"];
  sources: SourceDocument[];
  t: (key: string) => string;
}) {
  return (
    <View>
      <SectionTitle>{t("sections.riskAssessment")}</SectionTitle>

      <LabeledField
        label={t("risk.overallRiskLevel")}
        value={t(`riskLabels.${data.overallRiskLevel}`)}
      />
      <Paragraph>{data.riskSummary}</Paragraph>

      <SubsectionTitle>{t("risk.riskDistribution")}</SubsectionTitle>
      <View style={styles.labeledField}>
        <Text style={styles.meta}>
          {t("risk.matrixLabels.critical")}: {data.riskMatrix.critical} |{" "}
          {t("risk.matrixLabels.high")}: {data.riskMatrix.high} |{" "}
          {t("risk.matrixLabels.medium")}: {data.riskMatrix.medium} |{" "}
          {t("risk.matrixLabels.low")}: {data.riskMatrix.low}
        </Text>
      </View>

      {data.identifiedRisks.length > 0 && (
        <>
          <SubsectionTitle>{t("risk.identifiedRisks")}</SubsectionTitle>
          {data.identifiedRisks.map((risk) => (
            <View key={risk.category} style={styles.block} wrap={false}>
              <Text style={styles.blockTitle}>{risk.category}</Text>
              <Paragraph>{risk.description}</Paragraph>
              <View style={styles.labeledField}>
                <Text style={styles.meta}>
                  {t("risk.likelihood")}: {risk.likelihood.replace("-", " ")} |{" "}
                  {t("risk.impact")}: {risk.impact}
                </Text>
              </View>
              {risk.mitigationStrategies.length > 0 && (
                <>
                  <Text style={styles.label}>
                    {t("risk.mitigationStrategies")}:
                  </Text>
                  <BulletList items={risk.mitigationStrategies} />
                </>
              )}
              <SectionFootnotes
                citations={risk.citations}
                sources={sources}
                t={t}
              />
            </View>
          ))}
        </>
      )}
    </View>
  );
}

function RoadmapPhase({
  title,
  items,
  t,
}: {
  title: string;
  items: RoadmapItem[];
  t: (key: string) => string;
}) {
  if (items.length === 0) return null;
  return (
    <View>
      <SubsectionTitle>{title}</SubsectionTitle>
      {items.map((item) => (
        <View key={item.title} style={styles.block} wrap={false}>
          <Text style={styles.blockTitle}>{item.title}</Text>
          <Paragraph>{item.description}</Paragraph>
          <Text style={styles.meta}>
            {t(`roadmap.effortLabels.${item.effort}`)}{" "}
            {t("roadmap.effortSuffix")}
            {item.complianceAreas.length > 0 &&
              `  |  ${item.complianceAreas.join(", ")}`}
          </Text>
        </View>
      ))}
    </View>
  );
}

function RoadmapSection({
  data,
  t,
}: {
  data: AnalysisReport["implementationRoadmap"];
  t: (key: string) => string;
}) {
  return (
    <View>
      <SectionTitle>{t("sections.implementationRoadmap")}</SectionTitle>
      <RoadmapPhase
        title={t("roadmap.immediate")}
        items={data.immediate}
        t={t}
      />
      <RoadmapPhase
        title={t("roadmap.shortTerm")}
        items={data.shortTerm}
        t={t}
      />
      <RoadmapPhase
        title={t("roadmap.mediumTerm")}
        items={data.mediumTerm}
        t={t}
      />
      <RoadmapPhase title={t("roadmap.longTerm")} items={data.longTerm} t={t} />
    </View>
  );
}

function AdditionalSection({
  data,
  t,
}: {
  data: AnalysisReport["additionalConsiderations"];
  t: (key: string) => string;
}) {
  const sections = [
    {
      titleKey: "additional.stakeholderEngagement" as const,
      items: data.stakeholderEngagement,
    },
    { titleKey: "additional.monitoring" as const, items: data.monitoring },
    { titleKey: "additional.training" as const, items: data.training },
    {
      titleKey: "additional.documentation" as const,
      items: data.documentation,
    },
  ].filter((s) => s.items.length > 0);

  if (sections.length === 0) return null;

  return (
    <View>
      <SectionTitle>{t("sections.additionalConsiderations")}</SectionTitle>
      {sections.map((section) => (
        <View key={section.titleKey}>
          <SubsectionTitle>{t(section.titleKey)}</SubsectionTitle>
          <BulletList items={section.items} />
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
  t: (key: string) => string;
}) {
  const allSources = getAllSourcesForReferences(sources);
  if (allSources.length === 0) return null;

  return (
    <View>
      <SectionTitle>{t("sections.references")}</SectionTitle>
      {allSources.map((source) => {
        const formatted = formatSource(source);
        return (
          <View key={source.index} style={styles.referenceItem}>
            <Text style={styles.referenceIndex}>[{source.index + 1}]</Text>
            <View style={styles.referenceContent}>
              <Text style={styles.referenceTitle}>{formatted.title}</Text>
              {formatted.type === "url" && formatted.link && (
                <Link src={formatted.link} style={styles.referenceUrl}>
                  {formatted.link}
                </Link>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// =============================================================================
// Main PDF Document
// =============================================================================

export function AnalysisReportPDF({ report, sources, createdAt, t }: Props) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Footer t={t} />

        <ReportHeader metadata={report.metadata} createdAt={createdAt} t={t} />

        <ExecutiveSummarySection
          data={report.executiveSummary}
          sources={sources}
          t={t}
        />
        <View style={styles.separator} />

        <RegulatorySection data={report.regulatoryAlignment} t={t} />
        <View style={styles.separator} />

        <ComplianceAreasSection
          areas={report.complianceAreas}
          sources={sources}
          t={t}
        />
        <View style={styles.separator} />

        <RiskSection data={report.riskAssessment} sources={sources} t={t} />
        <View style={styles.separator} />

        <RoadmapSection data={report.implementationRoadmap} t={t} />
        <View style={styles.separator} />

        <AdditionalSection data={report.additionalConsiderations} t={t} />
        <View style={styles.separator} />

        <ReferencesSection sources={sources} t={t} />
      </Page>
    </Document>
  );
}
