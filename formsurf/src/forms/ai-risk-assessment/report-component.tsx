"use client";

/**
 * Report component for AI Risk Assessment analysis results.
 *
 * Professional document-style layout with footnote citations.
 * Each section displays its content with inline citation markers
 * and a footnotes block at the end of the section.
 */

import { ExternalLink, FileText, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  type ReactElement,
  useContext,
} from "react";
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
import type { AccordionSection } from "@/hooks/use-accordion-section";
import { useAccordionSection } from "@/hooks/use-accordion-section";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import type { ReportLayout } from "../types";
import {
  formatSource,
  getAllSourcesForReferences,
  getAreaSourceEntries,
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
import { AI_RISK_REPORT_VERSION } from "./report-schema";

// =============================================================================
// Types
// =============================================================================

type Props = {
  report: AnalysisReport;
  sources: SourceDocument[];
  locale: string;
  createdAt: string;
  /** "print" lays the report out for paper: everything expanded, no controls. */
  layout?: ReportLayout;
};

// =============================================================================
// Design Tokens
// =============================================================================

const statusColors: Record<ComplianceStatus, string> = {
  compliant: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
  partial: "bg-digg-orange-10 text-digg-warning-text border-digg-orange-25",
  "non-compliant": "bg-digg-pink-10 text-digg-error-text border-digg-pink-25",
  "requires-review":
    "bg-digg-brown-10 text-digg-brown-100 border-digg-brown-25",
};

const riskColors: Record<RiskLevel, string> = {
  low: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
  medium: "bg-digg-orange-10 text-digg-warning-text border-digg-orange-25",
  high: "bg-digg-pink-10 text-digg-error-text border-digg-pink-25",
  critical: "bg-digg-pink-10 text-digg-error-text border-digg-pink-25",
};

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
// Print Layout
// =============================================================================
//
// Page breaks: see `@/components/print/keep-together`.

/**
 * True when the report is laid out for print. The PDF runs no JavaScript, so
 * a collapsed accordion would stay collapsed: print renders every section
 * expanded, as plain markup.
 */
const PrintLayout = createContext(false);
const usePrintLayout = () => useContext(PrintLayout);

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

function ExpandAllButton({ section }: { section: AccordionSection }) {
  const t = useTranslations("report");
  if (usePrintLayout()) return null;

  return (
    <button
      type="button"
      onClick={section.toggleAll}
      className="text-sm font-medium text-digg-black-100 underline-offset-4 hover:underline whitespace-nowrap"
    >
      {section.allOpen ? t("accordion.collapseAll") : t("accordion.expandAll")}
    </button>
  );
}

function AccordionSectionHeader({
  title,
  section,
}: {
  title: string;
  section: AccordionSection;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <SectionTitle>{title}</SectionTitle>
      <ExpandAllButton section={section} />
    </div>
  );
}

/**
 * The collapsed row of a report accordion: title and badges on the left, an
 * optional metric on the right, and the ±. Sections whose rows have no score
 * (the AI Act classification, a regulation list) simply leave `metric` out —
 * the badge alone carries the state.
 */
function AccordionRow({
  title,
  badges,
  metric,
  metricLabel,
  metricClassName,
  progressValue,
  progressClassName,
  printLevel = 3,
}: {
  title: string;
  badges?: React.ReactNode;
  metric?: React.ReactNode;
  metricLabel?: string;
  metricClassName?: string;
  /** Rows for a scored thing show a bar; a classification or count has none. */
  progressValue?: number;
  progressClassName?: string;
  /**
   * Heading level of the row in print, where it is a plain heading rather
   * than Radix's h3 trigger. Rows under a subsection title sit one deeper.
   */
  printLevel?: 3 | 4;
}) {
  if (usePrintLayout()) {
    // The heading holds the title alone: it becomes the PDF bookmark, and
    // badges and score inside it would read as part of the name.
    const Heading = `h${printLevel}` as const;
    return (
      <div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <Heading className="font-medium text-digg-black-100 text-lg">
              {title}
            </Heading>
            {badges && (
              <div className="flex items-center gap-3 mt-2">{badges}</div>
            )}
          </div>
          {metric !== undefined && (
            <div className="text-right">
              <div className={`text-3xl font-bold ${metricClassName ?? ""}`}>
                {metric}
              </div>
              {metricLabel && (
                <div className="text-xs text-digg-brown-100">{metricLabel}</div>
              )}
            </div>
          )}
        </div>
        {progressValue !== undefined && (
          <Progress
            aria-hidden="true"
            value={progressValue}
            className={`h-2 mt-4 ${progressClassName ?? ""}`}
          />
        )}
      </div>
    );
  }

  return (
    <>
      <AccordionTrigger className="group items-start py-0 text-base hover:no-underline [&>svg]:hidden">
        <div className="flex flex-1 items-start justify-between gap-4">
          <div>
            <span className="font-medium text-digg-black-100 text-lg">
              {title}
            </span>
            {badges && (
              <div className="flex items-center gap-3 mt-2">{badges}</div>
            )}
          </div>
          {metric !== undefined && (
            <div className="text-right">
              <div className={`text-3xl font-bold ${metricClassName ?? ""}`}>
                {metric}
              </div>
              {metricLabel && (
                <div className="text-xs text-digg-brown-100">{metricLabel}</div>
              )}
            </div>
          )}
        </div>
        <span aria-hidden="true" className="mt-1 shrink-0 text-digg-black-100">
          <Plus className="size-5 group-data-[state=open]:hidden" />
          <Minus className="size-5 hidden group-data-[state=open]:block" />
        </span>
      </AccordionTrigger>
      {progressValue !== undefined && (
        // The score is rendered as text right above; the bar only reinforces
        // it. Radix gives this role="progressbar" but supplies neither an
        // accessible name nor aria-valuenow, so exposing it announces a
        // nameless, valueless progress bar (WCAG 4.1.2). Hidden instead.
        <Progress
          aria-hidden="true"
          value={progressValue}
          className={`h-2 mt-4 ${progressClassName ?? ""}`}
        />
      )}
    </>
  );
}

/**
 * A collapsible list of rows on screen; in print, the same rows expanded as
 * plain markup (no Radix state, no JavaScript needed).
 */
function ReportAccordion({
  section,
  heading,
  children,
}: {
  section: AccordionSection;
  /** The section's title row; in print it stays with the first row. */
  heading: React.ReactNode;
  /** `ReportItem`s. */
  children: React.ReactNode;
}) {
  if (usePrintLayout()) {
    // The heading joins the first item's own group rather than wrapping it
    // in another: with one group inside another, a first item taller than a
    // page would split from the heading (that break violates only the outer
    // group) and leave the heading alone at the foot of the page.
    const [first, ...rest] = Children.toArray(children);
    if (!isValidElement(first)) {
      return <HeadedBlocks heading={heading}>{children}</HeadedBlocks>;
    }
    return (
      <>
        {cloneElement(first as ReactElement<{ lead?: React.ReactNode }>, {
          lead: heading,
        })}
        {rest}
      </>
    );
  }
  return (
    <>
      {heading}
      <Accordion
        type="multiple"
        value={section.open}
        onValueChange={section.setOpen}
      >
        {children}
      </Accordion>
    </>
  );
}

const reportItemClasses =
  "bg-digg-white border border-digg-black-10 p-6 mb-4 last:border-b";

function ReportItem({
  value,
  lead,
  row,
  contentClassName = "",
  children,
}: {
  value: string;
  /**
   * Print only: a heading above the card that moves with it — the section's
   * title, when this is the section's first card.
   */
  lead?: React.ReactNode;
  /** The row header (`AccordionRow`): the trigger on screen. */
  row: React.ReactNode;
  contentClassName?: string;
  /** The body: what the accordion reveals. */
  children: React.ReactNode;
}) {
  if (usePrintLayout()) {
    // One card, one group: it moves to the next page whole rather than start
    // at the foot of one. A card taller than a page starts a fresh page and
    // splits there.
    return (
      <div className={keepTogether}>
        {lead}
        <div className={reportItemClasses}>
          <div className="mb-4">{row}</div>
          <div className={`text-base ${contentClassName}`}>{children}</div>
        </div>
      </div>
    );
  }
  return (
    <AccordionItem value={value} className={reportItemClasses}>
      {row}
      <AccordionContent className="pt-4 pb-0 text-base">
        <div className={contentClassName}>{children}</div>
      </AccordionContent>
    </AccordionItem>
  );
}

function SubsectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-lg font-medium text-digg-black-100 mb-3">{children}</h3>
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
  const t = useTranslations("report");
  const resolved = resolveCitations(citations, sources);
  if (resolved.length === 0) return null;

  return (
    <div className={`mt-6 pt-4 border-t border-digg-black-10 ${keepTogether}`}>
      <div className="text-xs text-digg-brown-100 uppercase tracking-wide mb-3">
        {t("citations.references")}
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
            <div key={i} className={`text-sm ${keepTogether}`}>
              <div className="flex items-start gap-2">
                <div className="shrink-0 text-digg-brown-100">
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
                  <div className="text-digg-brown-100 italic mt-1">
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
                      {t("citations.viewSource")}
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
  createdAt,
}: {
  metadata: AnalysisReport["metadata"];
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
          <h1 className="text-2xl font-bold text-digg-black-100 mb-2">
            {metadata.aiSystemName || t("metadata.aiSystemFallback")}
          </h1>
          <div className="text-digg-brown-100">
            {metadata.organizationName || ""}
          </div>
        </div>
        <div className="text-right text-sm text-digg-brown-100">
          <LocalDate
            date={createdAt}
            locale={locale}
            options={{ year: "numeric", month: "long", day: "numeric" }}
            className="whitespace-nowrap"
          />
          <div className="text-xs mt-1">v{AI_RISK_REPORT_VERSION}</div>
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
  const t = useTranslations("report");

  return (
    <section className="mb-10">
      <SectionTitle>{t("sections.executiveSummary")}</SectionTitle>

      <div className="bg-digg-bg p-6 border border-digg-black-10 rounded-lg space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-6">
          <div className="border border-digg-black-10 bg-digg-white p-6 text-center">
            <div
              className={`text-5xl font-bold ${scoreColor(data.overallScore)}`}
            >
              {data.overallScore}
            </div>
            <div className="text-sm text-digg-black-100 mt-2">
              {t("executiveSummary.overallScore")}
            </div>
            {/* Decorative — see the note on the other Progress above. */}
            <Progress
              aria-hidden="true"
              value={data.overallScore}
              className={`mt-3 h-2 ${progressColor(data.overallScore)}`}
            />
          </div>

          <div className="border border-digg-black-10 bg-digg-white p-6 text-center">
            <Badge
              variant="outline"
              className={`text-sm px-4 py-2 ${statusColors[data.complianceLevel]}`}
            >
              {t(`statusLabels.${data.complianceLevel}`)}
            </Badge>
            <div className="text-sm text-digg-black-100 mt-3">
              {t("executiveSummary.complianceLevel")}
            </div>
          </div>
        </div>

        {/* Strengths and gaps run full width: they are sentence-length, and
            squeezed into a third column they clipped to a couple of words. */}
        {data.keyStrengths.length > 0 && (
          <div
            className={`border border-digg-black-10 bg-digg-white p-6 ${keepTogether}`}
          >
            <div className="text-sm font-medium text-digg-black-100 mb-2">
              {t("executiveSummary.keyStrengths")}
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
        )}

        {data.criticalGaps.length > 0 && (
          <div
            className={`border border-digg-error-text border-l-4 bg-digg-white p-4 ${keepTogether}`}
          >
            <div className="text-sm font-medium text-digg-black-100 mb-2">
              {t("executiveSummary.criticalGaps")}
            </div>
            <ul className="text-sm text-digg-black-100 space-y-1">
              {data.criticalGaps.map((gap) => (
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

        <Paragraph>
          {data.recommendationSummary}
          <CitationMarkers citations={data.citations} sources={sources} />
        </Paragraph>

        <SectionFootnotes citations={data.citations} sources={sources} />
      </div>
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
  const t = useTranslations("report");
  const { euAiAct, gdprCompliance, nationalRegulations } = data;

  const aiActRiskColors: Record<string, string> = {
    minimal: "bg-digg-green-10 text-digg-green-100 border-digg-green-25",
    limited: "bg-digg-brown-10 text-digg-brown-100 border-digg-brown-25",
    high: "bg-digg-pink-10 text-digg-error-text border-digg-pink-25",
    unacceptable: "bg-digg-pink-10 text-digg-error-text border-digg-pink-25",
  };

  const values = ["euAiAct", "gdpr"];
  if (nationalRegulations.length > 0) values.push("national");
  const section = useAccordionSection(values);

  return (
    <section className="mb-10 break-before-page">
      <ReportAccordion
        section={section}
        heading={
          <AccordionSectionHeader
            title={t("sections.regulatoryAlignment")}
            section={section}
          />
        }
      >
        {/* EU AI Act — no score exists for a classification; the risk
            category badge is the whole state. */}
        <ReportItem
          value="euAiAct"
          row={
            <AccordionRow
              title={t("regulatory.euAiActClassification")}
              badges={
                <Badge
                  variant="outline"
                  className={`text-xs ${aiActRiskColors[euAiAct.riskCategory]}`}
                >
                  {t(`regulatory.aiActRiskLabels.${euAiAct.riskCategory}`)}
                </Badge>
              }
            />
          }
        >
          <Paragraph>{euAiAct.explanation}</Paragraph>
          {euAiAct.requirements.length > 0 && (
            <div className={keepTogether}>
              <div className="text-sm font-medium text-digg-brown-100 mb-2">
                {t("regulatory.applicableRequirements")}
              </div>
              <BulletList items={euAiAct.requirements} />
            </div>
          )}
          {euAiAct.prohibitions.length > 0 && (
            <div className={keepTogether}>
              <div className="text-sm font-medium text-digg-error-text mb-2">
                {t("regulatory.potentialProhibitions")}
              </div>
              <ul className="space-y-1">
                {euAiAct.prohibitions.map((p) => (
                  <li
                    key={p}
                    className={`text-sm text-digg-error-text flex items-start gap-2 ${keepTogether}`}
                  >
                    <span>⊘</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </ReportItem>

        {/* GDPR — same score/status/progress shape as a compliance area. */}
        <ReportItem
          value="gdpr"
          row={
            <AccordionRow
              title={t("regulatory.gdprCompliance")}
              badges={
                <Badge
                  variant="outline"
                  className={`text-xs ${statusColors[gdprCompliance.status]}`}
                >
                  {t(`statusLabels.${gdprCompliance.status}`)}
                </Badge>
              }
              metric={gdprCompliance.score}
              metricLabel={t("compliance.score")}
              metricClassName={scoreColor(gdprCompliance.score)}
              progressValue={gdprCompliance.score}
              progressClassName={progressColor(gdprCompliance.score)}
            />
          }
        >
          {gdprCompliance.keyIssues.length > 0 && (
            <div className={keepTogether}>
              <div className="text-sm font-medium text-digg-brown-100 mb-2">
                {t("regulatory.keyIssues")}
              </div>
              <BulletList items={gdprCompliance.keyIssues} />
            </div>
          )}
        </ReportItem>

        {/* National regulations — a bare string list in the schema, so the
            count is the only honest indicator for the collapsed row. */}
        {nationalRegulations.length > 0 && (
          <ReportItem
            value="national"
            row={
              <AccordionRow
                title={t("regulatory.nationalRegulations")}
                metric={nationalRegulations.length}
                metricLabel={t("regulatory.regulationsCount")}
                metricClassName="text-digg-black-100"
              />
            }
          >
            <BulletList items={nationalRegulations} />
          </ReportItem>
        )}
      </ReportAccordion>
    </section>
  );
}

// =============================================================================
// Compliance Areas
// =============================================================================

function AreaSources({
  area,
  sources,
}: {
  area: ComplianceArea;
  sources: SourceDocument[];
}) {
  const t = useTranslations("report");
  const entries = getAreaSourceEntries(sources, area);

  // null = attribution impossible (nothing retrieved for this report): omit.
  if (entries === null) return null;

  return (
    <div className={`mt-4 border-t border-digg-black-10 pt-3 ${keepTogether}`}>
      <div className="text-sm font-medium text-digg-brown-100 mb-2">
        {t("compliance.sourcesTitle")}
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-digg-brown-100 italic">
          {t("compliance.sourcesEmpty")}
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

function ComplianceAreaCard({
  area,
  sources,
  lead,
}: {
  area: ComplianceArea;
  sources: SourceDocument[];
  /** See `ReportItem`. */
  lead?: React.ReactNode;
}) {
  const t = useTranslations("report");

  return (
    <ReportItem
      value={area.area}
      lead={lead}
      row={
        <AccordionRow
          title={area.area}
          badges={
            <>
              <Badge
                variant="outline"
                className={`text-xs ${statusColors[area.status]}`}
              >
                {t(`statusLabels.${area.status}`)}
              </Badge>
              <Badge
                variant="outline"
                className={`text-xs ${riskColors[area.riskLevel]}`}
              >
                {t(`riskLabels.${area.riskLevel}`)}
              </Badge>
            </>
          }
          metric={area.score}
          metricLabel={t("compliance.score")}
          metricClassName={scoreColor(area.score)}
          progressValue={area.score}
          progressClassName={progressColor(area.score)}
        />
      }
    >
      <Paragraph>
        {area.summary}
        <CitationMarkers citations={area.citations} sources={sources} />
      </Paragraph>

      {area.keyFindings.length > 0 && (
        <div className={keepTogether}>
          <div className="text-sm font-medium text-digg-brown-100 mb-2">
            {t("compliance.keyFindings")}
          </div>
          <BulletList items={area.keyFindings} />
        </div>
      )}

      {area.regulatoryReferences.length > 0 && (
        <div className="text-xs text-digg-brown-100 mt-4">
          <span className="font-medium">
            {t("compliance.regulatoryReferences")}:{" "}
          </span>
          {area.regulatoryReferences.join(" • ")}
        </div>
      )}

      <SectionFootnotes citations={area.citations} sources={sources} />

      <AreaSources area={area} sources={sources} />
    </ReportItem>
  );
}

function ComplianceAreasSection({
  areas,
  sources,
}: {
  areas: ComplianceArea[];
  sources: SourceDocument[];
}) {
  const t = useTranslations("report");
  const section = useAccordionSection(areas.map((area) => area.area));

  return (
    <section className="mb-10 break-before-page">
      <ReportAccordion
        section={section}
        heading={
          <AccordionSectionHeader
            title={t("sections.complianceAnalysis")}
            section={section}
          />
        }
      >
        {areas.map((area) => (
          <ComplianceAreaCard key={area.area} area={area} sources={sources} />
        ))}
      </ReportAccordion>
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
  const t = useTranslations("report");

  return (
    <section className="mb-10 break-before-page">
      <SectionTitle>{t("sections.riskAssessment")}</SectionTitle>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        {/* Overall Risk */}
        <div
          className={`bg-digg-white border border-digg-black-10 p-6 ${keepTogether}`}
        >
          <SubsectionTitle>{t("risk.overallRiskLevel")}</SubsectionTitle>
          <Badge
            variant="outline"
            className={`text-sm px-4 py-2 mb-4 ${
              riskColors[data.overallRiskLevel]
            }`}
          >
            {t(`riskLabels.${data.overallRiskLevel}`)}
          </Badge>
          <Paragraph>{data.riskSummary}</Paragraph>
        </div>

        {/* Risk Matrix */}
        <div
          className={`bg-digg-white border border-digg-black-10 p-6 ${keepTogether}`}
        >
          <SubsectionTitle>{t("risk.riskDistribution")}</SubsectionTitle>
          <div className="grid grid-cols-4 gap-4 text-center">
            <div className="p-3 bg-digg-pink-10">
              <div className="text-2xl font-bold text-digg-error-text">
                {data.riskMatrix.critical}
              </div>
              <div className="text-xs text-digg-error-text">
                {t("risk.matrixLabels.critical")}
              </div>
            </div>
            <div className="p-3 bg-digg-pink-10">
              <div className="text-2xl font-bold text-digg-error-text">
                {data.riskMatrix.high}
              </div>
              <div className="text-xs text-digg-error-text">
                {t("risk.matrixLabels.high")}
              </div>
            </div>
            <div className="p-3 bg-digg-orange-10">
              <div className="text-2xl font-bold text-digg-warning-text">
                {data.riskMatrix.medium}
              </div>
              <div className="text-xs text-digg-warning-text">
                {t("risk.matrixLabels.medium")}
              </div>
            </div>
            <div className="p-3 bg-digg-green-10">
              <div className="text-2xl font-bold text-digg-green-100">
                {data.riskMatrix.low}
              </div>
              <div className="text-xs text-digg-green-100">
                {t("risk.matrixLabels.low")}
              </div>
            </div>
          </div>
        </div>
      </div>

      {data.identifiedRisks.length > 0 && (
        <IdentifiedRisks risks={data.identifiedRisks} sources={sources} />
      )}
    </section>
  );
}

/**
 * The overall risk level and matrix stay open above this — they are the
 * section's summary. Only the individual risks collapse.
 */
function IdentifiedRisks({
  risks,
  sources,
}: {
  risks: AnalysisReport["riskAssessment"]["identifiedRisks"];
  sources: SourceDocument[];
}) {
  const t = useTranslations("report");
  const section = useAccordionSection(risks.map((risk) => risk.category));

  return (
    <ReportAccordion
      section={section}
      heading={
        <div className="flex items-baseline justify-between gap-4">
          <SubsectionTitle>{t("risk.identifiedRisks")}</SubsectionTitle>
          <ExpandAllButton section={section} />
        </div>
      }
    >
      {risks.map((risk) => (
        <ReportItem
          key={risk.category}
          value={risk.category}
          row={
            <AccordionRow
              title={risk.category}
              printLevel={4}
              badges={
                <Badge
                  variant="outline"
                  className={`text-xs ${riskColors[risk.overallRisk]}`}
                >
                  {t(`riskLabels.${risk.overallRisk}`)}
                </Badge>
              }
            />
          }
        >
          <Paragraph>
            {risk.description}
            <CitationMarkers citations={risk.citations} sources={sources} />
          </Paragraph>
          <div className="grid grid-cols-2 gap-4 text-sm mb-4">
            <div>
              <span className="text-digg-brown-100">
                {t("risk.likelihood")}:{" "}
              </span>
              <span className="text-brown-600">
                {t(`risk.likelihoodLabels.${risk.likelihood}`)}
              </span>
            </div>
            <div>
              <span className="text-digg-brown-100">{t("risk.impact")}: </span>
              <span className="text-brown-600">
                {t(`risk.impactLabels.${risk.impact}`)}
              </span>
            </div>
          </div>
          {risk.mitigationStrategies.length > 0 && (
            <div className={keepTogether}>
              <div className="text-sm font-medium text-digg-brown-100 mb-2">
                {t("risk.mitigationStrategies")}
              </div>
              <BulletList items={risk.mitigationStrategies} />
            </div>
          )}
          <SectionFootnotes citations={risk.citations} sources={sources} />
        </ReportItem>
      ))}
    </ReportAccordion>
  );
}

// =============================================================================
// Implementation Roadmap
// =============================================================================

function RoadmapItemCard({ item }: { item: RoadmapItem }) {
  const t = useTranslations("report");

  const priorityColors: Record<string, string> = {
    critical: "border-l-digg-error-text bg-digg-pink-10",
    high: "border-l-digg-pink-100 bg-digg-pink-10",
    medium: "border-l-digg-warning-text bg-digg-orange-10",
    low: "border-l-digg-green-100 bg-digg-green-10",
  };

  return (
    <div
      className={`border border-digg-black-10 border-l-4 p-3 ${keepTogether} ${
        priorityColors[item.priority]
      }`}
    >
      <div className="flex items-start justify-between mb-2">
        <h4 className="font-medium text-sm text-digg-black-100">
          {item.title}
        </h4>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs bg-digg-white">
            {t(`roadmap.effortLabels.${item.effort}`)}{" "}
            {t("roadmap.effortSuffix")}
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
  const t = useTranslations("report");

  const phases = [
    {
      key: "immediate" as const,
      titleKey: "roadmap.immediate" as const,
      items: data.immediate,
    },
    {
      key: "shortTerm" as const,
      titleKey: "roadmap.shortTerm" as const,
      items: data.shortTerm,
    },
    {
      key: "mediumTerm" as const,
      titleKey: "roadmap.mediumTerm" as const,
      items: data.mediumTerm,
    },
    {
      key: "longTerm" as const,
      titleKey: "roadmap.longTerm" as const,
      items: data.longTerm,
    },
  ].filter((phase) => phase.items.length > 0);

  // The roadmap collapses by phase, not by item: its items are short, so a
  // row per item would be twenty near-empty rows, and the timeframes are
  // what a reader navigates by anyway.
  const section = useAccordionSection(phases.map((phase) => phase.key));

  return (
    <section className="mb-10 break-before-page">
      <ReportAccordion
        section={section}
        heading={
          <AccordionSectionHeader
            title={t("sections.implementationRoadmap")}
            section={section}
          />
        }
      >
        {phases.map((phase) => (
          <ReportItem
            key={phase.key}
            value={phase.key}
            row={
              <AccordionRow
                title={t(phase.titleKey)}
                metric={phase.items.length}
                metricLabel={t("roadmap.itemsCount")}
                metricClassName="text-digg-black-100"
              />
            }
            contentClassName="space-y-3"
          >
            {phase.items.map((item) => (
              <RoadmapItemCard key={item.title} item={item} />
            ))}
          </ReportItem>
        ))}
      </ReportAccordion>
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
  const t = useTranslations("report");
  const print = usePrintLayout();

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

  const title = (
    <SectionTitle>{t("sections.additionalConsiderations")}</SectionTitle>
  );
  const boxes = sections.map((section) => (
    <div
      className={`bg-digg-white border border-digg-black-10 p-6 ${keepTogether}`}
      key={section.titleKey}
    >
      <SubsectionTitle>{t(section.titleKey)}</SubsectionTitle>
      <BulletList items={section.items} />
    </div>
  ));

  return (
    <section className="mb-10">
      {print ? (
        // One column on paper; the title stays with the first box.
        <div className="space-y-6">
          <HeadedBlocks heading={title}>{boxes}</HeadedBlocks>
        </div>
      ) : (
        <>
          {title}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">{boxes}</div>
        </>
      )}
    </section>
  );
}

// =============================================================================
// References Section
// =============================================================================

function ReferencesSection({ sources }: { sources: SourceDocument[] }) {
  const t = useTranslations("report");
  const allSources = getAllSourcesForReferences(sources);
  const print = usePrintLayout();

  if (allSources.length === 0) return null;

  if (print) {
    // Paper can't expand a snippet or follow a hostname: each reference is
    // numbered as the [n] markers cite it, with its link written out.
    return (
      <section className="mb-10 break-before-page">
        <SectionTitle>{t("sections.references")}</SectionTitle>
        <ol className="space-y-2">
          {allSources.map((source) => {
            const formatted = formatSource(source);
            return (
              <li
                key={source.index}
                className={`flex items-start gap-3 text-sm ${keepTogether}`}
              >
                <span className="shrink-0 w-6 text-right font-medium text-digg-brown-100">
                  {source.index + 1}
                </span>
                <div className="min-w-0">
                  <div className="font-medium text-digg-black-100">
                    {formatted.title}
                  </div>
                  {formatted.type === "url" && formatted.link ? (
                    <a
                      href={formatted.link}
                      className="text-xs text-digg-green break-all"
                    >
                      {formatted.link}
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-digg-brown-100">
                      <FileText className="w-3 h-3" />
                      {t("citations.document")}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    );
  }

  return (
    <section className="mb-10 break-before-page">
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
                          <span className="text-xs text-digg-brown-100">
                            {new URL(formatted.link).hostname}
                          </span>
                        )}
                        {formatted.type === "file" && (
                          <span className="inline-flex items-center gap-1 text-xs text-digg-brown-100">
                            <FileText className="w-3 h-3" />
                            {t("citations.document")}
                          </span>
                        )}
                      </div>
                      {source.content && (
                        <p className="text-xs text-digg-brown-100 mt-1.5 line-clamp-2">
                          {source.content}
                        </p>
                      )}
                    </div>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 pb-3">
                  <div className="pl-9">
                    {source.content && (
                      <p className="text-sm text-digg-brown-100 whitespace-pre-wrap">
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

export function AIRiskAssessmentReport({
  report,
  sources,
  locale,
  createdAt,
  layout = "screen",
}: Props) {
  return (
    <PrintLayout value={layout === "print"}>
      <article className="max-w-none prose-brown">
        <ReportHeader
          metadata={report.metadata}
          locale={locale}
          createdAt={createdAt}
        />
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
    </PrintLayout>
  );
}
