"use client";

/**
 * Report component for HCG Self-Assessment analysis results.
 *
 * Professional document-style layout displaying human-centric governance
 * assessment with per-area breakdowns, risk matrix, and recommendations.
 * Design follows the Canva infographic template from the customer material.
 */

import { ExternalLink, FileText } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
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
import { formatSource, getAllSourcesForReferences } from "./citation-utils";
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
  locale: string;
  createdAt: string;
};

// =============================================================================
// Design Tokens
// =============================================================================

const practiceLevelColors: Record<PracticeLevel, string> = {
  early: "bg-digg-pink-10 text-digg-pink-100 border-digg-pink-25",
  partial: "bg-digg-orange-10 text-digg-orange-100 border-digg-orange-25",
  moderate: "bg-digg-brown-10 text-digg-brown-100 border-digg-brown-25",
  advanced: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
};

const riskColors: Record<RiskLevel, string> = {
  low: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
  "low-medium": "bg-digg-brown-10 text-digg-brown-100 border-digg-brown-25",
  medium: "bg-digg-orange-10 text-digg-orange-100 border-digg-orange-25",
  high: "bg-digg-pink-10 text-digg-error border-digg-pink-25",
};

const priorityColors: Record<Priority, string> = {
  critical: "border-l-digg-error bg-digg-pink-10",
  high: "border-l-digg-pink-100 bg-digg-pink-10",
  medium: "border-l-digg-orange-100 bg-digg-orange-10",
  low: "border-l-digg-green-100 bg-digg-green-10",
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
// Shared Section Components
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

function DateDisplay({ date, locale }: { date: Date; locale: string }) {
  return (
    <time dateTime={date.toISOString()} className="whitespace-nowrap">
      {date.toLocaleDateString(locale, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })}
    </time>
  );
}

const DynamicDateDisplay = dynamic(
  () => Promise.resolve({ default: DateDisplay }),
  {
    ssr: false,
    loading: () => (
      <div className="h-5 w-32 bg-digg-brown-25 rounded animate-pulse mb-2" />
    ),
  },
);

// =============================================================================
// Report Header
// =============================================================================

function ReportHeader({
  metadata,
  locale,
  createdAt,
}: {
  metadata: HCGAnalysisReport["metadata"];
  locale: string;
  createdAt: string;
}) {
  const t = useTranslations("report");
  const date = new Date(createdAt);

  return (
    <header className="mb-10">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-sm text-digg-brown-50 uppercase tracking-wide mb-1">
            {t("reportTitle")}
          </div>
          <h1 className="text-2xl font-bold text-digg-black-100 mb-2">
            {metadata.projectName}
          </h1>
          <div className="text-digg-brown-100">{metadata.organizationName}</div>
        </div>
        <div className="text-right text-sm text-digg-brown-50">
          <DynamicDateDisplay date={date} locale={locale} />
          <div className="text-xs mt-1">v{metadata.analysisVersion}</div>
        </div>
      </div>
      <Separator className="mt-6" />
    </header>
  );
}

// =============================================================================
// Assessment Summary
// =============================================================================

function AssessmentSummary({
  data,
}: {
  data: HCGAnalysisReport["assessmentSummary"];
}) {
  const t = useTranslations("report");

  return (
    <section className="mb-10">
      <SectionTitle>{t("sections.assessmentSummary")}</SectionTitle>

      <div className="bg-digg-bg p-6 border border-digg-black-10 rounded-lg space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="border border-digg-black-10 bg-digg-white p-6 text-center">
            <div
              className={`text-5xl font-bold ${scoreColor(data.overallScore)}`}
            >
              {data.overallScore}%
            </div>
            <div className="text-sm text-digg-black-100 mt-2">
              {t("summary.totalScore")}
            </div>
            <Progress
              value={data.overallScore}
              className={`mt-3 h-2 ${progressColor(data.overallScore)}`}
            />
          </div>

          <div className="border border-digg-black-10 bg-digg-white p-6 text-center">
            <Badge
              variant="outline"
              className={`text-sm px-4 py-2 ${practiceLevelColors[data.overallLevel]}`}
            >
              {t(`practiceLevelLabels.${data.overallLevel}`)}
            </Badge>
            <div className="text-sm text-digg-black-100 mt-3">
              {t("summary.overallLevel")}
            </div>
          </div>
        </div>

        <div className="border border-digg-black-10 bg-digg-white p-6">
          <div className="text-sm font-medium text-digg-black-100 mb-2">
            {t("summary.keyStrengths")}
          </div>
          <ul className="text-sm text-digg-black-100 space-y-1">
            {data.keyStrengths.map((strength) => (
              <li key={strength} className="flex items-start gap-2">
                <span className="text-digg-green-100">&#10003;</span>
                <span>{strength}</span>
              </li>
            ))}
          </ul>
        </div>

        {data.keyGaps.length > 0 && (
          <div className="border border-digg-error border-l-4 bg-digg-white p-4">
            <div className="text-sm font-medium text-digg-black-100 mb-2">
              {t("summary.keyGaps")}
            </div>
            <ul className="text-sm text-digg-black-100 space-y-1">
              {data.keyGaps.map((gap) => (
                <li key={gap} className="flex items-start gap-2">
                  <span>&#9888;</span>
                  <span>{gap}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <Paragraph>{data.overallRecommendation}</Paragraph>
      </div>
    </section>
  );
}

// =============================================================================
// Area Assessment Cards
// =============================================================================

function AreaAssessmentCard({ area }: { area: AreaAssessment }) {
  const t = useTranslations("report");

  return (
    <div className="bg-digg-white border border-digg-black-10 p-6 mb-4">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h4 className="font-medium text-digg-black-100 text-lg">
            {area.areaName}
          </h4>
          <div className="flex items-center gap-3 mt-2">
            <Badge
              variant="outline"
              className={`text-xs ${practiceLevelColors[area.practiceLevel]}`}
            >
              {t(`practiceLevelLabels.${area.practiceLevel}`)}
            </Badge>
            <Badge
              variant="outline"
              className={`text-xs ${riskColors[area.riskLevel]}`}
            >
              {t(`riskLabels.${area.riskLevel}`)}
            </Badge>
          </div>
        </div>
        <div className="text-right">
          <div className={`text-3xl font-bold ${scoreColor(area.score)}`}>
            {area.score}%
          </div>
          <div className="text-xs text-digg-brown-50">{t("areas.score")}</div>
        </div>
      </div>

      <Progress
        value={area.score}
        className={`h-2 mb-4 ${progressColor(area.score)}`}
      />

      <Paragraph>{area.summary}</Paragraph>

      {area.keyObservations.length > 0 && (
        <>
          <div className="text-sm font-medium text-digg-brown-100 mb-2">
            {t("areas.keyObservations")}
          </div>
          <BulletList items={area.keyObservations} />
        </>
      )}

      {area.recommendations.length > 0 && (
        <>
          <div className="text-sm font-medium text-digg-brown-100 mb-2">
            {t("areas.topRecommendations")}
          </div>
          <div className="space-y-2">
            {area.recommendations.map((rec) => (
              <div
                key={rec.title}
                className={`border border-digg-black-10 border-l-4 p-3 ${priorityColors[rec.priority]}`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-medium text-sm text-digg-black-100">
                    {rec.title}
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {t(`priorityLabels.${rec.priority}`)}
                  </Badge>
                </div>
                <p className="text-sm text-digg-brown-100">{rec.description}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function AreaAssessmentsSection({ areas }: { areas: AreaAssessment[] }) {
  const t = useTranslations("report");

  return (
    <section className="mb-10">
      <SectionTitle>{t("sections.detailedOverview")}</SectionTitle>
      {areas.map((area) => (
        <AreaAssessmentCard key={area.areaNumber} area={area} />
      ))}
    </section>
  );
}

// =============================================================================
// Risk Assessment
// =============================================================================

function RiskCategoryCard({ risk }: { risk: RiskCategory }) {
  const t = useTranslations("report");

  return (
    <div className="bg-digg-white border border-digg-black-10 p-6">
      <div className="flex items-start justify-between mb-3">
        <h4 className="font-medium text-digg-black-100 capitalize">
          {t(`riskCategories.${risk.category}`)}
        </h4>
        <Badge
          variant="outline"
          className={`text-xs ${riskColors[risk.riskLevel]}`}
        >
          {t(`riskLabels.${risk.riskLevel}`)}
        </Badge>
      </div>
      <div className="text-sm text-digg-brown-50 mb-3">
        {t("risk.impact")}: {t(`impactLabels.${risk.impact}`)}
      </div>
      <Paragraph>{risk.summary}</Paragraph>
      {risk.managementStrategies.length > 0 && (
        <>
          <div className="text-sm font-medium text-digg-brown-100 mb-2">
            {t("risk.managementStrategies")}
          </div>
          <BulletList items={risk.managementStrategies} />
        </>
      )}
    </div>
  );
}

function RiskAssessmentSection({
  data,
}: {
  data: HCGAnalysisReport["riskAssessment"];
}) {
  const t = useTranslations("report");

  return (
    <section className="mb-10">
      <SectionTitle>{t("sections.riskAssessment")}</SectionTitle>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div className="bg-digg-white border border-digg-black-10 p-6">
          <SubsectionTitle>{t("risk.overallRiskLevel")}</SubsectionTitle>
          <Badge
            variant="outline"
            className={`text-lg px-4 py-2 mb-4 ${riskColors[data.overallRiskLevel]}`}
          >
            {t(`riskLabels.${data.overallRiskLevel}`)}
          </Badge>
          <Paragraph>{data.riskSummary}</Paragraph>
        </div>

        <div className="bg-digg-white border border-digg-black-10 p-6">
          <SubsectionTitle>{t("risk.riskDistribution")}</SubsectionTitle>
          <div className="grid grid-cols-3 gap-4 text-center">
            <div className="p-3 bg-digg-pink-10">
              <div className="text-2xl font-bold text-digg-error">
                {data.riskCount.high}
              </div>
              <div className="text-xs text-digg-error">
                {t("risk.matrixLabels.high")}
              </div>
            </div>
            <div className="p-3 bg-digg-orange-10">
              <div className="text-2xl font-bold text-digg-orange-100">
                {data.riskCount.medium}
              </div>
              <div className="text-xs text-digg-orange-100">
                {t("risk.matrixLabels.medium")}
              </div>
            </div>
            <div className="p-3 bg-digg-green-10">
              <div className="text-2xl font-bold text-digg-green-100">
                {data.riskCount.low}
              </div>
              <div className="text-xs text-digg-green-100">
                {t("risk.matrixLabels.low")}
              </div>
            </div>
          </div>
        </div>
      </div>

      <SubsectionTitle>{t("risk.riskOverview")}</SubsectionTitle>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.riskCategories.map((risk) => (
          <RiskCategoryCard key={risk.category} risk={risk} />
        ))}
      </div>
    </section>
  );
}

// =============================================================================
// Implementation Recommendations
// =============================================================================

function ImplementationSection({
  data,
}: {
  data: HCGAnalysisReport["implementationRecommendations"];
}) {
  const t = useTranslations("report");

  return (
    <section className="mb-10">
      <SectionTitle>{t("sections.implementationRecommendations")}</SectionTitle>

      <div className="space-y-8">
        {data.map((category) => (
          <div key={category.category}>
            <SubsectionTitle>
              {t(`implementationCategories.${category.category}`)}
            </SubsectionTitle>
            <div className="space-y-3">
              {category.actions.map((action) => (
                <div
                  key={action.title}
                  className={`border border-digg-black-10 border-l-4 p-4 ${priorityColors[action.priority]}`}
                >
                  <div className="flex items-start justify-between mb-2">
                    <h4 className="font-medium text-digg-black-100">
                      {action.title}
                    </h4>
                    <Badge variant="outline" className="text-xs bg-digg-white">
                      {t(`priorityLabels.${action.priority}`)}
                    </Badge>
                  </div>
                  <p className="text-sm text-digg-brown-100 mb-3">
                    {action.description}
                  </p>
                  {action.relatedAreas.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {action.relatedAreas.map((area) => (
                        <Badge
                          key={area}
                          variant="secondary"
                          className="text-xs"
                        >
                          {area}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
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
  const t = useTranslations("report");
  const allSources = getAllSourcesForReferences(sources);

  if (allSources.length === 0) return null;

  return (
    <section className="mb-10">
      <SectionTitle>{t("sections.references")}</SectionTitle>
      <div className="bg-white rounded-lg border border-brown-200">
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
                            {t("citations.document")}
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
                        {t("citations.viewSource")}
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

export function HCGSelfAssessmentReport({
  report,
  sources,
  locale,
  createdAt,
}: Props) {
  const t = useTranslations("report");

  return (
    <article className="max-w-none prose-brown">
      <ReportHeader
        metadata={report.metadata}
        locale={locale}
        createdAt={createdAt}
      />
      <p className="text-sm text-digg-brown-50 italic mb-8">
        {t("implementationIntro")}
      </p>
      <AssessmentSummary data={report.assessmentSummary} />
      <AreaAssessmentsSection areas={report.areaAssessments} />
      <ImplementationSection data={report.implementationRecommendations} />
      <RiskAssessmentSection data={report.riskAssessment} />
      <ReferencesSection sources={sources} />
    </article>
  );
}
