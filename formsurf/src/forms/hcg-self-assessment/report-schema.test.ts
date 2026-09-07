import { describe, expect, it } from "vitest";

import {
  type AreaAssessment,
  areaAssessmentSchema,
  areaDraftSchema,
  assessmentSummaryDraftSchema,
  finalizeSummary,
  HCG_REPORT_VERSION,
  type HCGAnalysisReport,
  mergeImplementationCategories,
  overallFromAnswered,
  recommendationSchema,
} from "./report-schema";

describe("HCG report schema — discussion points", () => {
  it("requires every discussion point to cite at least one question id", () => {
    expect(
      recommendationSchema.safeParse({
        title: "Vem äger användarresan hos er?",
        description: "Ni har svarat att ansvaret är oklart.",
        basedOn: [],
      }).success,
    ).toBe(false);

    expect(
      recommendationSchema.safeParse({
        title: "Vem äger användarresan hos er?",
        description: "Ni har svarat att ansvaret är oklart.",
        basedOn: ["q2-end-to-end-ownership"],
      }).success,
    ).toBe(true);
  });

  it("no longer carries a priority", () => {
    const parsed = recommendationSchema.parse({
      title: "Vem äger användarresan hos er?",
      description: "Ni har svarat att ansvaret är oklart.",
      basedOn: ["q2-end-to-end-ownership"],
      priority: "critical",
    });
    expect(parsed).not.toHaveProperty("priority");
  });

  it("requires each area assessment to list the answers it rests on", () => {
    const area = {
      areaName: "Kommunicera tydligt",
      areaNumber: 2,
      practiceLevel: "partial",
      riskLevel: "medium",
      score: 40,
      summary: "Era svar tyder på …",
      keyObservations: ["Ni har svarat att …"],
      recommendations: [],
    };
    expect(areaAssessmentSchema.safeParse(area).success).toBe(false);
    expect(
      areaAssessmentSchema.safeParse({
        ...area,
        basedOn: ["q3-message-testing"],
      }).success,
    ).toBe(true);
  });

  it("bumps the report version when the report shape changes", () => {
    // 1.3 added `answered` per principle, so a principle nobody answered is
    // shown as having no basis instead of a level, a risk and a score.
    expect(HCG_REPORT_VERSION).toBe("1.3");
  });
});

describe("mergeImplementationCategories", () => {
  it("merges repeated categories into one, keeping first-appearance order", () => {
    const merged = mergeImplementationCategories([
      {
        category: "implementation",
        actions: [
          {
            title: "A?",
            description: "a",
            relatedAreas: [],
            basedOn: ["q1-budget-for-involvement"],
          },
        ],
      },
      {
        category: "governance-and-management",
        actions: [
          {
            title: "B?",
            description: "b",
            relatedAreas: [],
            basedOn: ["q2-end-to-end-ownership"],
          },
        ],
      },
      {
        category: "implementation",
        actions: [
          {
            title: "C?",
            description: "c",
            relatedAreas: [],
            basedOn: ["q3-message-testing"],
          },
        ],
      },
    ]);
    expect(merged.map((c) => c.category)).toEqual([
      "implementation",
      "governance-and-management",
    ]);
    expect(merged[0].actions.map((a) => a.title)).toEqual(["A?", "C?"]);
  });
});

describe("model-facing drafts", () => {
  it("does not ask the model for observations — code writes them from the answers", () => {
    expect(areaDraftSchema.shape).not.toHaveProperty("keyObservations");
    expect(areaAssessmentSchema.shape).toHaveProperty("keyObservations");
  });

  it("asks for the questions each strength and open question rests on, then finalizes them to strings", () => {
    const draft = assessmentSummaryDraftSchema.parse({
      overallLevel: "partial",
      overallScore: 50,
      overallRecommendation: "Era svar tyder på …",
      keyStrengths: [
        { text: "Ni har svarat att …", basedOn: ["q16-innovation-function"] },
      ],
      keyGaps: [
        { text: "Det framgår inte …", basedOn: ["q19-future-scenarios"] },
      ],
    });
    expect(finalizeSummary(draft)).toEqual({
      overallLevel: "partial",
      overallScore: 50,
      overallRecommendation: "Era svar tyder på …",
      keyStrengths: ["Ni har svarat att …"],
      keyGaps: ["Det framgår inte …"],
    });
  });

  it("requires at least one question id per strength", () => {
    expect(
      assessmentSummaryDraftSchema.safeParse({
        overallLevel: "partial",
        overallScore: 50,
        overallRecommendation: "…",
        keyStrengths: [{ text: "x", basedOn: [] }],
        keyGaps: [],
      }).success,
    ).toBe(false);
  });
});

describe("overallFromAnswered", () => {
  const area = (
    areaNumber: number,
    score: number,
    answered: boolean,
  ): AreaAssessment => ({
    areaName: `Area ${areaNumber}`,
    areaNumber,
    practiceLevel: "early",
    riskLevel: "high",
    score,
    summary: "…",
    keyObservations: [],
    answered,
    recommendations: [],
    basedOn: [],
  });

  const report = (areas: AreaAssessment[]): HCGAnalysisReport => ({
    assessmentSummary: {
      overallLevel: "partial",
      overallScore: 31,
      overallRecommendation: "…",
      keyStrengths: [],
      keyGaps: [],
    },
    areaAssessments: areas,
    implementationRecommendations: [],
    metadata: { projectName: "x" },
  });

  it("takes the total from the principles that were answered, and the level from the same bands", () => {
    const out = overallFromAnswered(
      report([
        area(1, 10, false),
        area(2, 10, false),
        area(3, 65, true),
        area(4, 65, true),
      ]),
    );
    expect(out.assessmentSummary.overallScore).toBe(65);
    expect(out.assessmentSummary.overallLevel).toBe("moderate");
  });

  it("leaves a fully answered report's own numbers alone", () => {
    // Nothing to correct: the total already rests on answers only, and it is
    // the figure the client has seen and accepted.
    const out = overallFromAnswered(
      report([area(1, 40, true), area(2, 46, true)]),
    );
    expect(out.assessmentSummary.overallScore).toBe(31);
    expect(out.assessmentSummary.overallLevel).toBe("partial");
  });

  it("keeps what the model wrote when nothing was answered: the renderers show no total", () => {
    const out = overallFromAnswered(
      report([area(1, 10, false), area(2, 10, false)]),
    );
    expect(out.assessmentSummary.overallScore).toBe(31);
  });

  it("leaves reports stored before the coverage flag untouched", () => {
    const legacy = report([area(1, 40, true), area(2, 60, true)]);
    const stripped = {
      ...legacy,
      areaAssessments: legacy.areaAssessments.map(({ answered, ...rest }) => ({
        ...rest,
      })),
    } as HCGAnalysisReport;
    expect(overallFromAnswered(stripped).assessmentSummary.overallScore).toBe(
      31,
    );
  });
});
