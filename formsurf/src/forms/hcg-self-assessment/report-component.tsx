"use client";

/**
 * Report component for HCG Self-Assessment analysis results.
 *
 * Professional document-style layout displaying human-centric governance
 * assessment with per-area breakdowns, risk matrix, and recommendations.
 * Design follows the Canva infographic template from the customer material.
 */

import { ExternalLink, FileText, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { LocalDate } from "@/components/local-date";
import { HeadedBlocks, keepTogether } from "@/components/print/keep-together";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { useAccordionSection } from "@/hooks/use-accordion-section";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import type { ReportLayout } from "../types";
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
  locale: string;
  createdAt: string;
  /**
   * `print` is the page the PDF is printed from (`/print/results/<uuid>`):
   * every area expanded, no interactive controls, an overview linking to
   * each area. It is printed without JavaScript, so it must be complete as
   * server-rendered.
   */
  layout?: ReportLayout;
};

/** Anchors the print layout links to: the overview and each area. */
const OVERVIEW_ID = "overview";
const areaId = (area: AreaAssessment) => `area-${area.areaNumber}`;

// =============================================================================
// Design Tokens
// =============================================================================

const practiceLevelColors: Record<PracticeLevel, string> = {
  early: "bg-digg-pink-10 text-digg-error-text border-digg-pink-25",
  partial: "bg-digg-orange-10 text-digg-warning-text border-digg-orange-25",
  moderate: "bg-digg-brown-10 text-digg-brown-100 border-digg-brown-25",
  advanced: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
};

const riskColors: Record<RiskLevel, string> = {
  low: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
  "low-medium": "bg-digg-brown-10 text-digg-brown-100 border-digg-brown-25",
  medium: "bg-digg-orange-10 text-digg-warning-text border-digg-orange-25",
  high: "bg-digg-pink-10 text-digg-error-text border-digg-pink-25",
};

/**
 * Discussion points carry no priority: a point to discuss with a "critical"
 * badge would contradict itself, and the client asked for the graded register
 * to go. One neutral treatment for every point.
 */
const discussionPointClasses =
  "border border-digg-black-10 border-l-4 border-l-digg-brown-25 bg-digg-bg";

const scoreColor = (score: number): string => {
  if (score >= 80) return "text-digg-green-100";
  if (score >= 60) return "text-digg-warning-text";
  if (score >= 40) return "text-digg-pink-100";
  return "text-digg-error-text";
};

const progressColor = (score: number): string => {
  if (score >= 80) return "[&>div]:bg-digg-green-100";
  if (score >= 60) return "[&>div]:bg-digg-warning-text";
  if (score >= 40) return "[&>div]:bg-digg-pink-100";
  return "[&>div]:bg-digg-error-text";
};

// =============================================================================
// Shared Section Components
// =============================================================================
//
// Page breaks: see `@/components/print/keep-together`.

function SectionTitle({
  children,
  id,
  className = "",
}: {
  children: React.ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <h2
      id={id}
      className={`text-xl font-semibold text-digg-black-100 mb-4 uppercase tracking-wide ${className}`}
    >
      {children}
    </h2>
  );
}

function SubsectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-lg font-medium text-digg-black-100 mb-3">{children}</h3>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-sm font-medium text-digg-brown-100 mb-2">
      {children}
    </div>
  );
}

/** A paragraph is never split across pages: it moves to the next one whole. */
function Paragraph({ children }: { children: React.ReactNode }) {
  return (
    <p className={`text-digg-brown-100 leading-relaxed mb-4 ${keepTogether}`}>
      {children}
    </p>
  );
}

function BulletList({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="space-y-2 mb-4">
      {items.map((item) => (
        <li
          key={item}
          className={`flex items-start gap-2 text-digg-brown-100 ${keepTogether}`}
        >
          <span className="text-digg-brown-100 mt-1">•</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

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

  return (
    <header className="mb-10">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-sm text-digg-brown-100 uppercase tracking-wide mb-1">
            {t("reportTitle")}
          </div>
          <h1 className="text-2xl font-bold text-digg-black-100">
            {metadata.projectName}
          </h1>
        </div>
        <div className="text-right text-sm text-digg-brown-100">
          <LocalDate
            date={createdAt}
            locale={locale}
            options={{ year: "numeric", month: "long", day: "numeric" }}
            className="whitespace-nowrap"
          />
          <div className="text-xs mt-1">v{HCG_REPORT_VERSION}</div>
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
  coverage,
}: {
  data: HCGAnalysisReport["assessmentSummary"];
  /** How many principles the respondents answered, of how many in the form. */
  coverage: { answered: number; total: number };
}) {
  const t = useTranslations("report");

  return (
    <section className="mb-10">
      <SectionTitle>{t("sections.assessmentSummary")}</SectionTitle>

      <div className="bg-digg-bg p-6 border border-digg-black-10 rounded-lg space-y-6">
        {coverage.answered === 0 ? (
          // Nothing was answered: there is no total to estimate from.
          <div className="border border-digg-black-10 bg-digg-white p-6 text-center">
            <Badge variant="outline" className="text-sm px-4 py-2">
              {t("areas.notAssessed")}
            </Badge>
            <div className="text-sm text-digg-black-100 mt-3">
              {t("summary.totalScore")}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-6">
            <div className="border border-digg-black-10 bg-digg-white p-6 text-center">
              <div
                className={`text-5xl font-bold ${scoreColor(data.overallScore)}`}
              >
                {data.overallScore}%
              </div>
              <div className="text-sm text-digg-black-100 mt-2">
                {t("summary.totalScore")}
              </div>
              {/* The score is rendered as text right above; the bar only
                  reinforces it. Radix gives this role="progressbar" but supplies
                  neither an accessible name nor aria-valuenow, so exposing it
                  announces a nameless, valueless progress bar (WCAG 4.1.2). */}
              <Progress
                aria-hidden="true"
                value={data.overallScore}
                className={`mt-3 h-2 ${progressColor(data.overallScore)}`}
              />
              {coverage.answered < coverage.total && (
                <p className="text-xs text-digg-brown-100 mt-3">
                  {t("summary.coverage", coverage)}
                </p>
              )}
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
        )}

        <div
          className={`border border-digg-black-10 bg-digg-white p-6 ${keepTogether}`}
        >
          <div className="text-sm font-medium text-digg-black-100 mb-2">
            {t("summary.keyStrengths")}
          </div>
          <ul className="text-sm text-digg-black-100 space-y-1">
            {data.keyStrengths.map((strength) => (
              <li
                key={strength}
                className={`flex items-start gap-2 ${keepTogether}`}
              >
                <span className="text-digg-green-100">&#10003;</span>
                <span>{strength}</span>
              </li>
            ))}
          </ul>
        </div>

        {data.keyGaps.length > 0 && (
          <div
            className={`border border-digg-error-text border-l-4 bg-digg-white p-4 ${keepTogether}`}
          >
            <div className="text-sm font-medium text-digg-black-100 mb-2">
              {t("summary.keyGaps")}
            </div>
            <ul className="text-sm text-digg-black-100 space-y-1">
              {data.keyGaps.map((gap) => (
                <li
                  key={gap}
                  className={`flex items-start gap-2 ${keepTogether}`}
                >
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

function AreaSources({
  sources,
  areaNumber,
}: {
  sources: SourceDocument[];
  areaNumber: number;
}) {
  const t = useTranslations("report");
  const entries = getAreaSourceEntries(sources, areaNumber);

  // null = attribution impossible (legacy report without tags): omit.
  if (entries === null) return null;

  return (
    <div className={`mt-4 border-t border-digg-black-10 pt-3 ${keepTogether}`}>
      <Label>{t("areas.sourcesTitle")}</Label>
      {entries.length === 0 ? (
        <p className="text-sm text-digg-brown-100 italic">
          {t("areas.sourcesEmpty")}
        </p>
      ) : (
        <ul className="space-y-1">
          {entries.map((entry) => (
            <li
              key={entry.docKey}
              className={`text-sm text-digg-brown-100 ${keepTogether}`}
            >
              {entry.link ? (
                <a
                  href={entry.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-digg-green hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  {entry.title}
                </a>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <FileText className="w-3 h-3" />
                  {entry.title}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * `answered` is written by code from the answers; reports stored before it
 * existed carry no flag, and keep the level, risk and score they were
 * generated with.
 */
const isUnanswered = (area: AreaAssessment) => area.answered === false;

/** Level and risk, or why the area has neither. */
function AreaBadges({ area }: { area: AreaAssessment }) {
  const t = useTranslations("report");

  if (isUnanswered(area)) {
    // Every question answered "not relevant": the principle was never sent
    // to the model. It is unanswered for the level and the score, and says so.
    return (
      <Badge variant="outline" className="text-xs">
        {t(area.notRelevant ? "areas.notApplicable" : "areas.notAssessed")}
      </Badge>
    );
  }

  return (
    <>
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
    </>
  );
}

function AreaScore({ area }: { area: AreaAssessment }) {
  const t = useTranslations("report");
  if (isUnanswered(area)) return null;

  return (
    <div className="text-right">
      <div className={`text-3xl font-bold ${scoreColor(area.score)}`}>
        {area.score}%
      </div>
      <div className="text-xs text-digg-brown-100">{t("areas.score")}</div>
    </div>
  );
}

function AreaScoreBar({ area }: { area: AreaAssessment }) {
  if (isUnanswered(area)) return null;
  // Decorative — see the note on the Progress in the summary.
  return (
    <Progress
      aria-hidden="true"
      value={area.score}
      className={`h-2 mt-4 ${progressColor(area.score)}`}
    />
  );
}

/** What the accordion reveals: the same on screen and in print. */
function AreaBody({
  area,
  sources,
}: {
  area: AreaAssessment;
  sources: SourceDocument[];
}) {
  const t = useTranslations("report");

  return (
    <>
      <Paragraph>
        {area.notRelevant ? t("areas.notApplicableText") : area.summary}
      </Paragraph>

      {area.keyObservations.length > 0 && (
        <div className={keepTogether}>
          <Label>{t("areas.keyObservations")}</Label>
          <BulletList items={area.keyObservations} />
        </div>
      )}

      {area.recommendations.length > 0 && (
        <div className="space-y-2">
          <HeadedBlocks
            heading={<Label>{t("areas.topRecommendations")}</Label>}
          >
            {area.recommendations.map((rec) => (
              <div
                key={rec.title}
                className={`${discussionPointClasses} p-3 ${keepTogether}`}
              >
                <div className="font-medium text-sm text-digg-black-100 mb-1">
                  {rec.title}
                </div>
                <p className="text-sm text-digg-brown-100">{rec.description}</p>
              </div>
            ))}
          </HeadedBlocks>
        </div>
      )}

      <AreaSources sources={sources} areaNumber={area.areaNumber} />
    </>
  );
}

function AreaAssessmentCard({
  area,
  sources,
}: {
  area: AreaAssessment;
  sources: SourceDocument[];
}) {
  return (
    <AccordionItem
      value={String(area.areaNumber)}
      className="bg-digg-white border border-digg-black-10 p-6 mb-4 last:border-b"
    >
      <AccordionTrigger className="group items-start py-0 text-base hover:no-underline [&>svg]:hidden">
        <div className="flex flex-1 items-start justify-between gap-4">
          <div>
            <span className="font-medium text-digg-black-100 text-lg">
              {area.areaName}
            </span>
            <div className="flex items-center gap-3 mt-2">
              <AreaBadges area={area} />
            </div>
          </div>
          <AreaScore area={area} />
        </div>
        <span aria-hidden="true" className="mt-1 shrink-0 text-digg-black-100">
          <Plus className="size-5 group-data-[state=open]:hidden" />
          <Minus className="size-5 hidden group-data-[state=open]:block" />
        </span>
      </AccordionTrigger>

      <AreaScoreBar area={area} />

      <AccordionContent className="pt-4 pb-0 text-base">
        <AreaBody area={area} sources={sources} />
      </AccordionContent>
    </AccordionItem>
  );
}

function AreaAssessmentsSection({
  areas,
  sources,
}: {
  areas: AreaAssessment[];
  sources: SourceDocument[];
}) {
  const t = useTranslations("report");
  const section = useAccordionSection(
    areas.map((area) => String(area.areaNumber)),
  );

  return (
    <section className="mb-10">
      <div className="flex items-baseline justify-between gap-4">
        <SectionTitle>{t("sections.detailedOverview")}</SectionTitle>
        <button
          type="button"
          onClick={section.toggleAll}
          className="text-sm font-medium text-digg-black-100 underline-offset-4 hover:underline whitespace-nowrap"
        >
          {section.allOpen ? t("areas.collapseAll") : t("areas.expandAll")}
        </button>
      </div>
      <Accordion
        type="multiple"
        value={section.open}
        onValueChange={section.setOpen}
      >
        {areas.map((area) => (
          <AreaAssessmentCard
            key={area.areaNumber}
            area={area}
            sources={sources}
          />
        ))}
      </Accordion>
    </section>
  );
}

// =============================================================================
// Print layout: overview and areas
// =============================================================================
//
// A PDF cannot collapse, so the print layout stands in for the accordion with
// navigation: the overview is the accordion's collapsed state, each row a link
// to its area; each area starts a page, with a link back. The headings become
// the PDF's bookmark outline (Chromium builds it from h1–h6), which is why the
// area name is a heading of its own here rather than the accordion trigger's
// whole content.

function AreaOverview({ areas }: { areas: AreaAssessment[] }) {
  const t = useTranslations("report");

  return (
    <section className="break-before-page mb-10">
      <SectionTitle id={OVERVIEW_ID}>
        {t("sections.detailedOverview")}
      </SectionTitle>
      <ul className="border-t border-digg-black-10">
        {areas.map((area) => (
          <li
            key={area.areaNumber}
            className={`border-b border-digg-black-10 ${keepTogether}`}
          >
            <a
              href={`#${areaId(area)}`}
              className="flex items-center justify-between gap-4 py-3 text-digg-black-100 no-underline"
            >
              <span className="font-medium">{area.areaName}</span>
              <span className="flex shrink-0 items-center gap-3">
                <AreaBadges area={area} />
                <span
                  className={`w-12 text-right text-lg font-bold ${isUnanswered(area) ? "" : scoreColor(area.score)}`}
                >
                  {isUnanswered(area) ? "" : `${area.score}%`}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PrintAreaSection({
  area,
  sources,
}: {
  area: AreaAssessment;
  sources: SourceDocument[];
}) {
  const t = useTranslations("report");

  return (
    <section className="break-before-page">
      <a
        href={`#${OVERVIEW_ID}`}
        className="mb-2 block text-right text-xs text-digg-brown-100 underline"
      >
        {t("pdf.backToOverview")}
      </a>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3
            id={areaId(area)}
            className="font-medium text-digg-black-100 text-lg"
          >
            {area.areaName}
          </h3>
          <div className="flex items-center gap-3 mt-2">
            <AreaBadges area={area} />
          </div>
        </div>
        <AreaScore area={area} />
      </div>
      <AreaScoreBar area={area} />
      <div className="pt-4">
        <AreaBody area={area} sources={sources} />
      </div>
    </section>
  );
}

// =============================================================================
// Implementation Recommendations
// =============================================================================

function ImplementationSection({
  data,
  print,
}: {
  data: HCGAnalysisReport["implementationRecommendations"];
  /** In print the section starts a page, after the last area. */
  print: boolean;
}) {
  const t = useTranslations("report");

  return (
    <section className={`mb-10 ${print ? "break-before-page" : ""}`}>
      <SectionTitle>{t("sections.implementationRecommendations")}</SectionTitle>

      <div className="space-y-8">
        {data.map((category) => (
          <div key={category.category} className="space-y-3">
            <HeadedBlocks
              heading={
                <SubsectionTitle>
                  {t(`implementationCategories.${category.category}`)}
                </SubsectionTitle>
              }
            >
              {category.actions.map((action) => (
                <div
                  key={action.title}
                  className={`${discussionPointClasses} p-4 ${keepTogether}`}
                >
                  <h4 className="font-medium text-digg-black-100 mb-2">
                    {action.title}
                  </h4>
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
            </HeadedBlocks>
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
  const entries = getReferenceEntries(sources);

  if (entries.length === 0) return null;

  return (
    <section className="mb-10">
      <SectionTitle>{t("sections.references")}</SectionTitle>
      <div className="bg-white rounded-lg border border-brown-200">
        <Accordion type="multiple" className="w-full">
          {entries.map((entry, entryIndex) => (
            <AccordionItem
              key={entry.docKey}
              value={entry.docKey}
              className="border-b border-digg-brown-10 last:border-b-0"
            >
              <AccordionTrigger className="px-4 py-3 hover:no-underline hover:bg-digg-brown-10/50">
                <div className="flex items-start gap-3 text-left">
                  <div className="shrink-0 w-6 h-6 bg-digg-brown-10 flex items-center justify-center text-xs font-medium text-digg-brown-100 mt-0.5">
                    {entryIndex + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-digg-black-100 text-sm">
                      {entry.title}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      {entry.link ? (
                        <span className="text-xs text-digg-brown-100">
                          {new URL(entry.link).hostname}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-digg-brown-100">
                          <FileText className="w-3 h-3" />
                          {t("citations.document")}
                        </span>
                      )}
                      {entry.chunkCount > 1 && (
                        <span className="text-xs text-digg-brown-100">
                          ×{entry.chunkCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-3">
                <div className="pl-9">
                  {entry.link && (
                    <a
                      href={entry.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm text-digg-green hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {t("citations.viewSource")}
                    </a>
                  )}
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}

/**
 * The print layout's references: every entry with its link written out, since
 * there is nothing to expand on paper.
 */
function PrintReferencesSection({ sources }: { sources: SourceDocument[] }) {
  const t = useTranslations("report");
  const entries = getReferenceEntries(sources);

  if (entries.length === 0) return null;

  return (
    <section className="mb-10">
      {/* The list can run for pages, so it is not one group: the heading
          only refuses a page break right after it. */}
      <SectionTitle className="break-after-avoid">
        {t("sections.references")}
      </SectionTitle>
      <ol className="space-y-2">
        {entries.map((entry, entryIndex) => (
          <li
            key={entry.docKey}
            className={`flex items-start gap-3 text-sm ${keepTogether}`}
          >
            <span className="shrink-0 w-6 h-6 bg-digg-brown-10 flex items-center justify-center text-xs font-medium text-digg-brown-100">
              {entryIndex + 1}
            </span>
            <span className="min-w-0">
              <span className="block font-medium text-digg-black-100">
                {entry.title}
              </span>
              {entry.link ? (
                <a
                  href={entry.link}
                  className="block break-all text-xs text-digg-green underline"
                >
                  {entry.link}
                </a>
              ) : (
                <span className="text-xs text-digg-brown-100">
                  {t("citations.document")}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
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
  layout = "screen",
}: Props) {
  const t = useTranslations("report");
  const print = layout === "print";

  return (
    <article className="max-w-none prose-brown">
      <ReportHeader
        metadata={report.metadata}
        locale={locale}
        createdAt={createdAt}
      />
      <p className="text-sm text-digg-brown-100 italic mb-8">
        {t("implementationIntro")}
      </p>
      <AssessmentSummary
        data={report.assessmentSummary}
        coverage={{
          answered: report.areaAssessments.filter(
            (area) => area.answered !== false,
          ).length,
          total: report.areaAssessments.length,
        }}
      />
      {print ? (
        <>
          <AreaOverview areas={report.areaAssessments} />
          {report.areaAssessments.map((area) => (
            <PrintAreaSection
              key={area.areaNumber}
              area={area}
              sources={sources}
            />
          ))}
          {report.implementationRecommendations.length > 0 && (
            <ImplementationSection
              data={report.implementationRecommendations}
              print
            />
          )}
          <PrintReferencesSection sources={sources} />
          <p className="mt-8 border-t border-digg-black-10 pt-3 text-xs text-digg-brown-100">
            {t("pdf.disclaimer")}
          </p>
        </>
      ) : (
        <>
          <AreaAssessmentsSection
            areas={report.areaAssessments}
            sources={sources}
          />
          <ImplementationSection
            data={report.implementationRecommendations}
            print={false}
          />
          <ReferencesSection sources={sources} />
        </>
      )}
    </article>
  );
}
