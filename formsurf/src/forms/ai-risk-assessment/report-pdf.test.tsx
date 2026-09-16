/**
 * Regression test for the analysis report PDF.
 *
 * Production saw `Error: unsupported number: -9.44…e+21` from
 * @react-pdf/pdfkit on multi-page reports because the absolutely-positioned
 * footer had no explicit height — Yoga collapsed it to ~2^37, which
 * propagated to child coordinates. This test renders a large synthetic
 * report (multi-page) through `renderToBuffer` and asserts no crash.
 */

import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { disableReactActEnvironment } from "@/test-utils/react-act-environment";
// Font registration side effect — the templates use the Roboto families.
import "@/lib/pdf/fonts";

import { AnalysisReportPDF } from "./report-pdf";
import type { AnalysisReport } from "./report-schema";

const longParagraph =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(40);

const longUrl =
  "https://example.gov.eu/regulations/ai-act/annex-iii/section-4/" +
  "very-deep-and-extremely-long-pathname-without-any-hyphens-or-spaces-" +
  "thatwouldnormallyallowwordbreakingsoittriggersthepdflayoutcrash" +
  "?article=12&paragraph=3&subpoint=b&reference=2026-05-01-final-text";

function makeArea(name: string): AnalysisReport["complianceAreas"][number] {
  return {
    area: name,
    score: 72,
    status: "partial",
    riskLevel: "medium",
    summary: longParagraph,
    keyFindings: Array.from(
      { length: 8 },
      (_, i) => `Finding ${i + 1}: ${longParagraph}`,
    ),
    recommendations: [],
    regulatoryReferences: ["EU AI Act Art. 9", "GDPR Art. 35"],
    citations: [{ indexes: [0, 1], reasoning: "Supports the finding." }],
  };
}

const largeReport: AnalysisReport = {
  executiveSummary: {
    overallScore: 70,
    complianceLevel: "partial",
    keyStrengths: Array.from({ length: 6 }, (_, i) => `Strength ${i + 1}`),
    criticalGaps: Array.from({ length: 6 }, (_, i) => `Gap ${i + 1}`),
    recommendationSummary: longParagraph,
    citations: [],
  },
  complianceAreas: Array.from({ length: 7 }, (_, i) =>
    makeArea(`Area ${i + 1}`),
  ),
  riskAssessment: {
    overallRiskLevel: "high",
    identifiedRisks: Array.from({ length: 5 }, (_, i) => ({
      category: `Risk ${i + 1}`,
      description: longParagraph,
      likelihood: "high" as const,
      impact: "major" as const,
      overallRisk: "high" as const,
      mitigationStrategies: Array.from(
        { length: 5 },
        (_, j) => `Mitigation ${j + 1}: ${longParagraph}`,
      ),
      timeframe: "short-term" as const,
    })),
    riskMatrix: { critical: 1, high: 3, medium: 4, low: 2 },
    riskSummary: longParagraph,
  },
  regulatoryAlignment: {
    euAiAct: {
      riskCategory: "high",
      classification: "High-risk AI system per Annex III",
      requirements: ["Risk management", "Data governance", "Human oversight"],
      prohibitions: [],
      explanation: longParagraph,
    },
    gdprCompliance: {
      score: 65,
      status: "partial",
      keyIssues: ["Lawful basis unclear", "DPIA missing"],
      dataProcessingLawfulness: "questionable",
    },
    nationalRegulations: ["Swedish Patient Data Act"],
  },
  implementationRoadmap: {
    immediate: [
      {
        title: "Document risk assessment",
        description: longParagraph,
        priority: "critical",
        effort: "high",
        timeframe: "immediate",
        complianceAreas: ["Area 1", "Area 2"],
        dependencies: [],
      },
    ],
    shortTerm: [],
    mediumTerm: [],
    longTerm: [],
  },
  additionalConsiderations: {
    stakeholderEngagement: Array.from(
      { length: 4 },
      (_, i) => `Stakeholder ${i + 1}`,
    ),
    monitoring: Array.from({ length: 4 }, (_, i) => `Monitoring ${i + 1}`),
    training: Array.from({ length: 4 }, (_, i) => `Training ${i + 1}`),
    documentation: Array.from(
      { length: 4 },
      (_, i) => `Documentation ${i + 1}`,
    ),
  },
  metadata: {
    aiSystemName: "Synthetic Test AI",
    organizationName: "Synthetic Test Org",
  },
};

const sources: SourceDocument[] = [
  {
    index: 0,
    content: "doc 0",
    title: "EU AI Act",
    mediaType: "url",
    url: longUrl,
  },
  {
    index: 1,
    content: "doc 1",
    title: "GDPR",
    mediaType: "url",
    url: longUrl,
  },
];

// react-pdf renders through its own reconciler; see the helper for why.
disableReactActEnvironment();

const t = (key: string) => key;

describe("AnalysisReportPDF", () => {
  it("renders a large report without layout crash", async () => {
    const buffer = await renderToBuffer(
      AnalysisReportPDF({
        report: largeReport,
        sources,
        createdAt: "2026-05-01T00:00:00.000Z",
        t,
      }),
    );

    expect(buffer.byteLength).toBeGreaterThan(0);
    expect(buffer.subarray(0, 4).toString("ascii")).toBe("%PDF");
  }, 30_000);

  // Per-area sources are omitted when nothing was retrieved; the template
  // must still lay out every area card.
  it("renders a report with no retrieved sources", async () => {
    const buffer = await renderToBuffer(
      AnalysisReportPDF({
        report: largeReport,
        sources: [],
        createdAt: "2026-05-01T00:00:00.000Z",
        t,
      }),
    );

    expect(buffer.subarray(0, 4).toString("ascii")).toBe("%PDF");
  }, 30_000);
});
