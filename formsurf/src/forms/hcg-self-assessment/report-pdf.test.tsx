import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { disableReactActEnvironment } from "@/test-utils/react-act-environment";
// Font registration side effect - the template uses the Roboto family,
// including the italic face for the intro line.
import "@/lib/pdf/fonts";

import { AnalysisReportPDF } from "./report-pdf";
import type { AreaAssessment, HCGAnalysisReport } from "./report-schema";

const makeArea = (n: number): AreaAssessment => ({
  areaName: `Area ${n}`,
  areaNumber: n,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 45,
  summary: `Summary for area ${n}`,
  keyObservations: [`Observation ${n}.1`],
  recommendations: [
    {
      title: `Rec ${n}.1`,
      description: "Do the thing",
      basedOn: [`q${n}-example`],
    },
  ],
  basedOn: [`q${n}-example`],
});

const report: HCGAnalysisReport = {
  assessmentSummary: {
    overallLevel: "partial",
    overallScore: 45,
    overallRecommendation: "Keep going.",
    keyStrengths: ["A strength"],
    keyGaps: ["A gap"],
  },
  areaAssessments: [makeArea(1), makeArea(2)],
  implementationRecommendations: [],
  metadata: {
    projectName: "Project",
  },
};

// react-pdf renders through its own reconciler; see the helper for why.
disableReactActEnvironment();

const t = (key: string) => key;

describe("HCG report PDF", () => {
  it("renders with tagged sources (per-area attribution active)", async () => {
    const sources: SourceDocument[] = [
      {
        index: 0,
        content: "chunk 0",
        title: "Doc 0",
        mediaType: "url",
        url: "https://example.gov/a",
        tags: ["sections.prompt-1"],
      } as SourceDocument,
    ];

    const buffer = await renderToBuffer(
      <AnalysisReportPDF
        report={report}
        sources={sources}
        createdAt="2026-08-18T00:00:00.000Z"
        t={t}
      />,
    );

    expect(buffer.length).toBeGreaterThan(0);
  });

  it("renders a principle nobody answered, without its level, risk or score", async () => {
    const buffer = await renderToBuffer(
      <AnalysisReportPDF
        report={{
          ...report,
          areaAssessments: [{ ...makeArea(1), answered: false }, makeArea(2)],
        }}
        sources={[]}
        createdAt="2026-08-18T00:00:00.000Z"
        t={t}
      />,
    );

    expect(buffer.length).toBeGreaterThan(0);
  });

  it("renders a principle answered not relevant throughout, saying so instead of a summary", async () => {
    const buffer = await renderToBuffer(
      <AnalysisReportPDF
        report={{
          ...report,
          areaAssessments: [
            {
              ...makeArea(1),
              answered: false,
              notRelevant: true,
              summary: "",
              recommendations: [],
            },
            makeArea(2),
          ],
        }}
        sources={[]}
        createdAt="2026-08-18T00:00:00.000Z"
        t={t}
      />,
    );

    expect(buffer.length).toBeGreaterThan(0);
  });

  it("renders legacy reports whose sources have no tags", async () => {
    const sources: SourceDocument[] = [
      {
        index: 0,
        content: "legacy chunk",
        title: "Legacy Doc",
        mediaType: "file",
        filename: "legacy.pdf",
      },
    ];

    const buffer = await renderToBuffer(
      <AnalysisReportPDF
        report={report}
        sources={sources}
        createdAt="2026-08-18T00:00:00.000Z"
        t={t}
      />,
    );

    expect(buffer.length).toBeGreaterThan(0);
  });
});
