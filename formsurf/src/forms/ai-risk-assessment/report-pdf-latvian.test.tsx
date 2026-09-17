/**
 * Regression test for Latin Extended-A characters in the report PDF.
 *
 * The @react-pdf built-in Helvetica encodes text as WinAnsi (Latin-1) and
 * silently substituted wrong glyphs for Latvian diacritics (ā, ē, ģ, ķ, ļ,
 * ņ, š, ū, ž) when the `lv` locale was added. The templates now use Roboto
 * (registered in @/lib/pdf/fonts), which covers the full range. This test
 * renders Latvian content and asserts the embedded font is Roboto — with
 * the built-in fonts nothing would be embedded and the name would not
 * appear in the output.
 */

import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { disableReactActEnvironment } from "@/test-utils/react-act-environment";
// Font registration side effect — the templates use the Roboto families.
import "@/lib/pdf/fonts";

import { AnalysisReportPDF } from "./report-pdf";
import type { AnalysisReport } from "./report-schema";

const lvParagraph =
  "MI sistēmas pārredzamība un izsekojamība ir būtiska — īpaši attiecībā uz " +
  "ģenerētajiem lēmumiem, kļūdu pārvaldību un piekļuves kontroli. Šī sadaļa " +
  "novērtē atbilstību ES MI akta prasībām.";

const latvianReport: AnalysisReport = {
  executiveSummary: {
    overallScore: 70,
    complianceLevel: "partial",
    keyStrengths: ["Šifrēšana glabāšanas laikā"],
    criticalGaps: ["Trūkst cilvēka virsvadības"],
    recommendationSummary: lvParagraph,
    citations: [],
  },
  complianceAreas: [
    {
      area: "Pārredzamība un kontrole",
      score: 72,
      status: "partial",
      riskLevel: "medium",
      summary: lvParagraph,
      keyFindings: [`Konstatējums: ${lvParagraph}`],
      recommendations: [],
      regulatoryReferences: ["ES MI akta 13. pants", "VDAR 35. pants"],
      citations: [{ indexes: [0], reasoning: "Pamato konstatējumu." }],
    },
  ],
  riskAssessment: {
    overallRiskLevel: "high",
    identifiedRisks: [
      {
        category: "Ļaunprātīga izmantošana",
        description: lvParagraph,
        likelihood: "high",
        impact: "major",
        overallRisk: "high",
        mitigationStrategies: [`Mazināšana: ${lvParagraph}`],
        timeframe: "short-term",
      },
    ],
    riskMatrix: { critical: 1, high: 3, medium: 4, low: 2 },
    riskSummary: lvParagraph,
  },
  regulatoryAlignment: {
    euAiAct: {
      riskCategory: "high",
      classification: "Augsta riska MI sistēma saskaņā ar III pielikumu",
      requirements: ["Riska pārvaldība", "Cilvēka virsvadība"],
      prohibitions: [],
      explanation: lvParagraph,
    },
    gdprCompliance: {
      score: 65,
      status: "partial",
      keyIssues: ["Neskaidrs tiesiskais pamats"],
      dataProcessingLawfulness: "questionable",
    },
    nationalRegulations: ["Latvijas Administratīvā procesa likums"],
  },
  implementationRoadmap: {
    immediate: [
      {
        title: "Dokumentēt riska novērtējumu",
        description: lvParagraph,
        priority: "critical",
        effort: "high",
        timeframe: "immediate",
        complianceAreas: ["Pārredzamība un kontrole"],
        dependencies: [],
      },
    ],
    shortTerm: [],
    mediumTerm: [],
    longTerm: [],
  },
  additionalConsiderations: {
    stakeholderEngagement: ["Ieinteresēto pušu iesaiste"],
    monitoring: ["Uzraudzība un žurnalēšana"],
    training: ["Apmācība un spēju veidošana"],
    documentation: ["Dokumentācija"],
  },
  metadata: {
    aiSystemName: "Mākslīgā intelekta sistēma ĀĒĪŪŌ ģķļņšž",
    organizationName: 'SIA "Piemērs" — Rīga',
  },
};

const sources: SourceDocument[] = [
  {
    index: 0,
    content: "dok 0",
    title: "ES MI akts (latviešu valodā)",
    mediaType: "url",
    url: "https://eur-lex.europa.eu/legal-content/LV/TXT/?uri=CELEX:32024R1689",
  },
];

// react-pdf renders through its own reconciler; see the helper for why.
disableReactActEnvironment();

const t = (key: string) => key;

describe("AnalysisReportPDF with Latvian content", () => {
  it("renders with the Unicode-capable Roboto fonts embedded", async () => {
    const buffer = await renderToBuffer(
      AnalysisReportPDF({
        report: latvianReport,
        sources,
        createdAt: "2026-08-14T00:00:00.000Z",
        t,
      }),
    );

    expect(buffer.subarray(0, 4).toString("ascii")).toBe("%PDF");
    // Embedded font subsets carry the family name (e.g. "ABCDEF+Roboto");
    // the WinAnsi built-ins that mangled Latvian diacritics would not.
    const pdfText = buffer.toString("latin1");
    expect(pdfText).toContain("Roboto");
    expect(pdfText).not.toContain("Helvetica");
  }, 30_000);
});
