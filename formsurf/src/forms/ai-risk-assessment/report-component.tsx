"use client";

/**
 * Report component for AI Risk Assessment analysis results.
 *
 * Professional document-style layout with footnote citations.
 * Each section displays its content with inline citation markers
 * and a footnotes block at the end of the section.
 */

import { ExternalLink, FileText } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import {
  formatSource,
  getAllSourcesForReferences,
  resolveCitations,
} from "./citation-utils";
import type {
  AnalysisReport,
  Citation,
  ComplianceArea,
  ComplianceStatus,
  RiskLevel,
  RoadmapItem,
} from "./report-schema";

// =============================================================================
// Types
// =============================================================================

type Props = {
  report: AnalysisReport;
  sources: SourceDocument[];
  locale?: string;
};

// =============================================================================
// Design Tokens
// =============================================================================

const statusColors: Record<ComplianceStatus, string> = {
  compliant: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
  partial: "bg-digg-orange-10 text-digg-orange-100 border-digg-orange-25",
  "non-compliant": "bg-digg-pink-10 text-digg-error border-digg-pink-25",
  "requires-review":
    "bg-digg-brown-10 text-digg-brown-100 border-digg-brown-25",
};

const statusLabels: Record<ComplianceStatus, string> = {
  compliant: "Compliant",
  partial: "Partial Compliance",
  "non-compliant": "Non-Compliant",
  "requires-review": "Requires Review",
};

const riskColors: Record<RiskLevel, string> = {
  low: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
  medium: "bg-digg-orange-10 text-digg-orange-100 border-digg-orange-25",
  high: "bg-digg-pink-10 text-digg-pink-100 border-digg-pink-25",
  critical: "bg-digg-pink-10 text-digg-error border-digg-pink-25",
};

const riskLabels: Record<RiskLevel, string> = {
  low: "Low Risk",
  medium: "Medium Risk",
  high: "High Risk",
  critical: "Critical Risk",
};

const scoreColor = (score: number): string => {
  if (score >= 80) return "text-digg-green-100";
  if (score >= 60) return "text-digg-orange-100";
  if (score >= 40) return "text-digg-pink-100";
  return "text-digg-error";
};

const progressColor = (score: number): string => {
  if (score >= 80) return "[&>div]:bg-digg-green-100";
  if (score >= 60) return "[&>div]:bg-digg-orange-100";
  if (score >= 40) return "[&>div]:bg-digg-pink-100";
  return "[&>div]:bg-digg-error";
};

// =============================================================================
// Section Components
// =============================================================================

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xl font-semibold text-digg-black-100 mb-4 uppercase tracking-wide">
      {children}
    </h2>
  );
}

function SubsectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-lg font-medium text-digg-black-100 mb-3">{children}</h3>
  );
}

function Paragraph({ children }: { children: React.ReactNode }) {
  return <p className="text-digg-brown-100 leading-relaxed mb-4">{children}</p>;
}

function BulletList({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="space-y-2 mb-4">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2 text-digg-brown-100">
          <span className="text-digg-brown-25 mt-1">•</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

// =============================================================================
// Citation Components
// =============================================================================

function CitationMarkers({
  citations,
  sources,
}: {
  citations: Citation[] | undefined;
  sources: SourceDocument[];
}) {
  if (!citations || citations.length === 0) return null;

  const allIndexes = citations.flatMap((c) => c.indexes);
  const uniqueIndexes = [...new Set(allIndexes)].sort((a, b) => a - b);

  return (
    <span className="inline-flex gap-0.5 ml-1">
      {uniqueIndexes.map((index) => {
        const source = sources.find((s) => s.index === index);
        if (!source) return null;
        return (
          <sup
            key={index}
            className="text-xs text-digg-green font-medium cursor-help"
            title={source.title}
          >
            [{index + 1}]
          </sup>
        );
      })}
    </span>
  );
}

function SectionFootnotes({
  citations,
  sources,
}: {
  citations: Citation[] | undefined;
  sources: SourceDocument[];
}) {
  const resolved = resolveCitations(citations, sources);
  if (resolved.length === 0) return null;

  return (
    <div className="mt-6 pt-4 border-t border-digg-black-10">
      <div className="text-xs text-digg-brown-50 uppercase tracking-wide mb-3">
        References
      </div>
      <div className="space-y-3">
        {resolved.map((citation, i) => {
          // Deduplicate titles from same root document
          const uniqueTitles = [
            ...new Set(citation.sources.map((s) => s.title)),
          ];

          // Deduplicate URLs for view source links
          type UrlSource = Extract<SourceDocument, { mediaType: "url" }>;
          const urlSources = citation.sources.filter(
            (s): s is UrlSource => s.mediaType === "url",
          );
          const uniqueUrls = new Map<string, UrlSource>();
          for (const source of urlSources) {
            if (!uniqueUrls.has(source.url)) {
              uniqueUrls.set(source.url, source);
            }
          }

          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: this is static, who cares.
            <div key={i} className="text-sm">
              <div className="flex items-start gap-2">
                <div className="shrink-0 text-digg-brown-25">
                  {citation.sources.map((s) => (
                    <span key={s.index} className="mr-1">
                      [{s.index + 1}]
                    </span>
                  ))}
                </div>
                <div>
                  <div className="text-digg-brown-100 font-medium">
                    {uniqueTitles.join(", ")}
                  </div>
                  <div className="text-digg-brown-50 italic mt-1">
                    "{citation.reasoning}"
                  </div>
                  {[...uniqueUrls.values()].map((s) => (
                    <a
                      key={s.url}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-digg-green hover:underline mt-1 mr-2"
                    >
                      <ExternalLink className="w-3 h-3" />
                      View source
                    </a>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================
// Report Header
// =============================================================================

function ReportHeader({
  metadata,
  locale,
}: {
  metadata: AnalysisReport["metadata"];
  locale?: string;
}) {
  const date = new Date(metadata.analysisDate);

  return (
    <header className="mb-10">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-sm text-digg-brown-50 uppercase tracking-wide mb-1">
            AI Compliance Analysis Report
          </div>
          <h1 className="text-2xl font-bold text-digg-black-100 mb-2">
            {metadata.aiSystemName}
          </h1>
          <div className="text-digg-brown-100">{metadata.organizationName}</div>
        </div>
        <div className="text-right text-sm text-digg-brown-50">
          <div>
            {date.toLocaleDateString(locale, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </div>
          <div className="text-xs mt-1">v{metadata.analysisVersion}</div>
        </div>
      </div>
      <Separator className="mt-6" />
    </header>
  );
}

// =============================================================================
// Executive Summary
// =============================================================================

function ExecutiveSummary({
  data,
  sources,
}: {
  data: AnalysisReport["executiveSummary"];
  sources: SourceDocument[];
}) {
  return (
    <section className="mb-10">
      <SectionTitle>Executive Summary</SectionTitle>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        {/* Overall Score */}
        <div className="border border-digg-black-10 p-6 text-center">
          <div
            className={`text-5xl font-bold ${scoreColor(data.overallScore)}`}
          >
            {data.overallScore}
          </div>
          <div className="text-sm text-digg-black-100 mt-2">Overall Score</div>
          <Progress
            value={data.overallScore}
            className={`mt-3 h-2 ${progressColor(data.overallScore)}`}
          />
        </div>

        {/* Compliance Status */}
        <div className="border border-digg-black-10 p-6 text-center">
          <Badge
            variant="outline"
            className={`text-sm px-4 py-2 ${
              statusColors[data.complianceLevel]
            }`}
          >
            {statusLabels[data.complianceLevel]}
          </Badge>
          <div className="text-sm text-digg-black-100 mt-3">
            Compliance Level
          </div>
        </div>

        {/* Risk Summary */}
        <div className="border border-digg-black-10 p-6">
          <div className="text-sm text-digg-black-100 mb-2">Key Strengths</div>
          <ul className="text-sm text-digg-black-100 space-y-1">
            {data.keyStrengths.slice(0, 3).map((strength) => (
              <li key={strength} className="flex items-start gap-2">
                <span className="text-digg-green-100">✓</span>
                <span className="line-clamp-1">{strength}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Critical Gaps */}
      {data.criticalGaps.length > 0 && (
        <div className="bg-digg-bg border border-digg-error border-l-4 p-4 mb-6">
          <div className="text-sm font-medium text-digg-black-100 mb-2">
            Critical Gaps Requiring Immediate Attention
          </div>
          <ul className="text-sm text-digg-black-100 space-y-1">
            {data.criticalGaps.map((gap) => (
              <li key={gap} className="flex items-start gap-2">
                <span>⚠</span>
                <span>{gap}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Recommendation Summary */}
      <Paragraph>
        {data.recommendationSummary}
        <CitationMarkers citations={data.citations} sources={sources} />
      </Paragraph>

      <SectionFootnotes citations={data.citations} sources={sources} />
    </section>
  );
}

// =============================================================================
// Regulatory Alignment
// =============================================================================

function RegulatorySection({
  data,
}: {
  data: AnalysisReport["regulatoryAlignment"];
}) {
  const { euAiAct, gdprCompliance, nationalRegulations } = data;

  const aiActRiskColors: Record<string, string> = {
    minimal: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
    limited: "bg-digg-brown-10 text-digg-brown-100 border-digg-brown-25",
    high: "bg-digg-pink-10 text-digg-pink-100 border-digg-pink-25",
    unacceptable: "bg-digg-pink-10 text-digg-error border-digg-pink-25",
  };

  return (
    <section className="mb-10">
      <SectionTitle>Regulatory Alignment</SectionTitle>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        {/* EU AI Act */}
        <div className="bg-digg-white border border-digg-black-10 p-6">
          <SubsectionTitle>EU AI Act Classification</SubsectionTitle>
          <div className="mb-4">
            <Badge
              variant="outline"
              className={`text-sm ${aiActRiskColors[euAiAct.riskCategory]}`}
            >
              {euAiAct.riskCategory.charAt(0).toUpperCase() +
                euAiAct.riskCategory.slice(1)}{" "}
              Risk
            </Badge>
          </div>
          <Paragraph>{euAiAct.explanation}</Paragraph>
          {euAiAct.requirements.length > 0 && (
            <>
              <div className="text-sm font-medium text-digg-brown-100 mb-2">
                Applicable Requirements
              </div>
              <BulletList items={euAiAct.requirements} />
            </>
          )}
          {euAiAct.prohibitions.length > 0 && (
            <>
              <div className="text-sm font-medium text-digg-error mb-2">
                Potential Prohibitions
              </div>
              <ul className="space-y-1">
                {euAiAct.prohibitions.map((p) => (
                  <li
                    key={p}
                    className="text-sm text-digg-error flex items-start gap-2"
                  >
                    <span>⊘</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {/* GDPR */}
        <div className="bg-digg-white border border-digg-black-10 p-6">
          <SubsectionTitle>GDPR Compliance</SubsectionTitle>
          <div className="flex items-center gap-4 mb-4">
            <div
              className={`text-3xl font-bold ${scoreColor(
                gdprCompliance.score,
              )}`}
            >
              {gdprCompliance.score}
            </div>
            <Badge
              variant="outline"
              className={`text-sm ${statusColors[gdprCompliance.status]}`}
            >
              {statusLabels[gdprCompliance.status]}
            </Badge>
          </div>
          <Progress
            value={gdprCompliance.score}
            className={`h-2 mb-4 ${progressColor(gdprCompliance.score)}`}
          />
          {gdprCompliance.keyIssues.length > 0 && (
            <>
              <div className="text-sm font-medium text-digg-brown-100 mb-2">
                Key Issues
              </div>
              <BulletList items={gdprCompliance.keyIssues} />
            </>
          )}
        </div>
      </div>

      {nationalRegulations.length > 0 && (
        <div className="bg-digg-white border border-digg-black-10 p-6">
          <SubsectionTitle>National Regulations</SubsectionTitle>
          <BulletList items={nationalRegulations} />
        </div>
      )}
    </section>
  );
}

// =============================================================================
// Compliance Areas
// =============================================================================

function ComplianceAreaCard({
  area,
  sources,
}: {
  area: ComplianceArea;
  sources: SourceDocument[];
}) {
  return (
    <div className="bg-digg-white border border-digg-black-10 p-6 mb-4">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h4 className="font-medium text-digg-black-100 text-lg">
            {area.area}
          </h4>
          <div className="flex items-center gap-3 mt-2">
            <Badge
              variant="outline"
              className={`text-xs ${statusColors[area.status]}`}
            >
              {statusLabels[area.status]}
            </Badge>
            <Badge
              variant="outline"
              className={`text-xs ${riskColors[area.riskLevel]}`}
            >
              {riskLabels[area.riskLevel]}
            </Badge>
          </div>
        </div>
        <div className="text-right">
          <div className={`text-3xl font-bold ${scoreColor(area.score)}`}>
            {area.score}
          </div>
          <div className="text-xs text-digg-brown-50">Score</div>
        </div>
      </div>

      <Progress
        value={area.score}
        className={`h-2 mb-4 ${progressColor(area.score)}`}
      />

      <Paragraph>
        {area.summary}
        <CitationMarkers citations={area.citations} sources={sources} />
      </Paragraph>

      {area.keyFindings.length > 0 && (
        <>
          <div className="text-sm font-medium text-digg-brown-100 mb-2">
            Key Findings
          </div>
          <BulletList items={area.keyFindings} />
        </>
      )}

      {area.regulatoryReferences.length > 0 && (
        <div className="text-xs text-digg-brown-50 mt-4">
          <span className="font-medium">Regulatory References: </span>
          {area.regulatoryReferences.join(" • ")}
        </div>
      )}

      <SectionFootnotes citations={area.citations} sources={sources} />
    </div>
  );
}

function ComplianceAreasSection({
  areas,
  sources,
}: {
  areas: ComplianceArea[];
  sources: SourceDocument[];
}) {
  return (
    <section className="mb-10">
      <SectionTitle>Compliance Analysis</SectionTitle>
      {areas.map((area) => (
        <ComplianceAreaCard key={area.area} area={area} sources={sources} />
      ))}
    </section>
  );
}

// =============================================================================
// Risk Assessment
// =============================================================================

function RiskSection({
  data,
  sources,
}: {
  data: AnalysisReport["riskAssessment"];
  sources: SourceDocument[];
}) {
  return (
    <section className="mb-10">
      <SectionTitle>Risk Assessment</SectionTitle>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        {/* Overall Risk */}
        <div className="bg-digg-white border border-digg-black-10 p-6">
          <SubsectionTitle>Overall Risk Level</SubsectionTitle>
          <Badge
            variant="outline"
            className={`text-lg px-4 py-2 mb-4 ${
              riskColors[data.overallRiskLevel]
            }`}
          >
            {riskLabels[data.overallRiskLevel]}
          </Badge>
          <Paragraph>{data.riskSummary}</Paragraph>
        </div>

        {/* Risk Matrix */}
        <div className="bg-digg-white border border-digg-black-10 p-6">
          <SubsectionTitle>Risk Distribution</SubsectionTitle>
          <div className="grid grid-cols-4 gap-4 text-center">
            <div className="p-3 bg-digg-pink-10">
              <div className="text-2xl font-bold text-digg-error">
                {data.riskMatrix.critical}
              </div>
              <div className="text-xs text-digg-error">Critical</div>
            </div>
            <div className="p-3 bg-digg-pink-10">
              <div className="text-2xl font-bold text-digg-pink-100">
                {data.riskMatrix.high}
              </div>
              <div className="text-xs text-digg-pink-100">High</div>
            </div>
            <div className="p-3 bg-digg-orange-10">
              <div className="text-2xl font-bold text-digg-orange-100">
                {data.riskMatrix.medium}
              </div>
              <div className="text-xs text-digg-orange-100">Medium</div>
            </div>
            <div className="p-3 bg-digg-green-10">
              <div className="text-2xl font-bold text-digg-green-100">
                {data.riskMatrix.low}
              </div>
              <div className="text-xs text-digg-green-100">Low</div>
            </div>
          </div>
        </div>
      </div>

      {/* Identified Risks */}
      {data.identifiedRisks.length > 0 && (
        <>
          <SubsectionTitle>Identified Risks</SubsectionTitle>
          <div className="space-y-4">
            {data.identifiedRisks.map((risk) => (
              <div
                key={risk.category}
                className="bg-digg-white border border-digg-black-10 p-6"
              >
                <div className="flex items-start justify-between mb-3">
                  <h4 className="font-medium text-digg-black-100">
                    {risk.category}
                  </h4>
                  <Badge
                    variant="outline"
                    className={`text-xs ${riskColors[risk.overallRisk]}`}
                  >
                    {riskLabels[risk.overallRisk]}
                  </Badge>
                </div>
                <Paragraph>
                  {risk.description}
                  <CitationMarkers
                    citations={risk.citations}
                    sources={sources}
                  />
                </Paragraph>
                <div className="grid grid-cols-2 gap-4 text-sm mb-4">
                  <div>
                    <span className="text-digg-brown-50">Likelihood: </span>
                    <span className="text-digg-brown-100 capitalize">
                      {risk.likelihood.replace("-", " ")}
                    </span>
                  </div>
                  <div>
                    <span className="text-digg-brown-50">Impact: </span>
                    <span className="text-digg-brown-100 capitalize">
                      {risk.impact}
                    </span>
                  </div>
                </div>
                {risk.mitigationStrategies.length > 0 && (
                  <>
                    <div className="text-sm font-medium text-digg-brown-100 mb-2">
                      Mitigation Strategies
                    </div>
                    <BulletList items={risk.mitigationStrategies} />
                  </>
                )}
                <SectionFootnotes
                  citations={risk.citations}
                  sources={sources}
                />
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

// =============================================================================
// Implementation Roadmap
// =============================================================================

function RoadmapItemCard({ item }: { item: RoadmapItem }) {
  const priorityColors: Record<string, string> = {
    critical: "border-l-digg-error bg-digg-pink-10",
    high: "border-l-digg-pink-100 bg-digg-pink-10",
    medium: "border-l-digg-orange-100 bg-digg-orange-10",
    low: "border-l-digg-green-100 bg-digg-green-10",
  };

  const effortLabels: Record<string, string> = {
    minimal: "Minimal",
    low: "Low",
    medium: "Medium",
    high: "High",
    extensive: "Extensive",
  };

  return (
    <div
      className={`border border-digg-black-10 border-l-4 p-4 ${
        priorityColors[item.priority]
      }`}
    >
      <div className="flex items-start justify-between mb-2">
        <h4 className="font-medium text-digg-black-100">{item.title}</h4>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs bg-digg-white">
            {effortLabels[item.effort]} effort
          </Badge>
        </div>
      </div>
      <p className="text-sm text-digg-brown-100 mb-3">{item.description}</p>
      {item.complianceAreas.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {item.complianceAreas.map((area) => (
            <Badge key={area} variant="secondary" className="text-xs">
              {area}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

function RoadmapSection({
  data,
}: {
  data: AnalysisReport["implementationRoadmap"];
}) {
  const phases = [
    { key: "immediate", title: "Immediate (0-1 month)", items: data.immediate },
    {
      key: "shortTerm",
      title: "Short-term (1-3 months)",
      items: data.shortTerm,
    },
    {
      key: "mediumTerm",
      title: "Medium-term (3-6 months)",
      items: data.mediumTerm,
    },
    { key: "longTerm", title: "Long-term (6+ months)", items: data.longTerm },
  ] as const;

  return (
    <section className="mb-10">
      <SectionTitle>Implementation Roadmap</SectionTitle>

      <div className="space-y-8">
        {phases.map(
          (phase) =>
            phase.items.length > 0 && (
              <div key={phase.key}>
                <SubsectionTitle>{phase.title}</SubsectionTitle>
                <div className="space-y-3">
                  {phase.items.map((item) => (
                    <RoadmapItemCard key={item.title} item={item} />
                  ))}
                </div>
              </div>
            ),
        )}
      </div>
    </section>
  );
}

// =============================================================================
// Additional Considerations
// =============================================================================

function AdditionalSection({
  data,
}: {
  data: AnalysisReport["additionalConsiderations"];
}) {
  const sections = [
    { title: "Stakeholder Engagement", items: data.stakeholderEngagement },
    { title: "Monitoring", items: data.monitoring },
    { title: "Training & Capacity Building", items: data.training },
    { title: "Documentation", items: data.documentation },
  ].filter((s) => s.items.length > 0);

  if (sections.length === 0) return null;

  return (
    <section className="mb-10">
      <SectionTitle>Additional Considerations</SectionTitle>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {sections.map((section) => (
          <div
            key={section.title}
            className="bg-digg-white border border-digg-black-10 p-6"
          >
            <SubsectionTitle>{section.title}</SubsectionTitle>
            <BulletList items={section.items} />
          </div>
        ))}
      </div>
    </section>
  );
}

// =============================================================================
// References Section
// =============================================================================

function ReferencesSection({ sources }: { sources: SourceDocument[] }) {
  const allSources = getAllSourcesForReferences(sources);

  if (allSources.length === 0) return null;

  return (
    <section className="mb-10">
      <SectionTitle>References</SectionTitle>
      <div className="bg-digg-white border border-digg-black-10">
        <Accordion type="multiple" className="w-full">
          {allSources.map((source) => {
            const formatted = formatSource(source);
            return (
              <AccordionItem
                key={source.index}
                value={`source-${source.index}`}
                className="border-b border-digg-brown-10 last:border-b-0"
              >
                <AccordionTrigger className="px-4 py-3 hover:no-underline hover:bg-digg-brown-10/50">
                  <div className="flex items-start gap-3 text-left">
                    <div className="shrink-0 w-6 h-6 bg-digg-brown-10 flex items-center justify-center text-xs font-medium text-digg-brown-100 mt-0.5">
                      {source.index + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-digg-black-100 text-sm">
                        {formatted.title}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {formatted.type === "url" && formatted.link && (
                          <span className="text-xs text-digg-brown-25">
                            {new URL(formatted.link).hostname}
                          </span>
                        )}
                        {formatted.type === "file" && (
                          <span className="inline-flex items-center gap-1 text-xs text-digg-brown-25">
                            <FileText className="w-3 h-3" />
                            Document
                          </span>
                        )}
                      </div>
                      {source.content && (
                        <p className="text-xs text-digg-brown-25 mt-1.5 line-clamp-2">
                          {source.content}
                        </p>
                      )}
                    </div>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 pb-3">
                  <div className="pl-9">
                    {source.content && (
                      <p className="text-sm text-digg-brown-50 whitespace-pre-wrap">
                        {source.content}
                      </p>
                    )}
                    {formatted.type === "url" && formatted.link && (
                      <a
                        href={formatted.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sm text-digg-green hover:underline mt-3"
                      >
                        <ExternalLink className="w-3 h-3" />
                        View source
                      </a>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      </div>
    </section>
  );
}

// =============================================================================
// Main Report Component
// =============================================================================

export function AIRiskAssessmentReport({ report, sources, locale }: Props) {
  return (
    <article className="max-w-none prose-brown">
      <ReportHeader metadata={report.metadata} locale={locale} />
      <ExecutiveSummary data={report.executiveSummary} sources={sources} />
      <RegulatorySection data={report.regulatoryAlignment} />
      <ComplianceAreasSection
        areas={report.complianceAreas}
        sources={sources}
      />
      <RiskSection data={report.riskAssessment} sources={sources} />
      <RoadmapSection data={report.implementationRoadmap} />
      <AdditionalSection data={report.additionalConsiderations} />
      <ReferencesSection sources={sources} />
    </article>
  );
}
