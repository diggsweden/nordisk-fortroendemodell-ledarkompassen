import { describe, expect, it } from "vitest";

import { dedupeReport } from "./analysis-dedupe";
import type { HCGAnalysisReport } from "./report-schema";

const q16 =
  "Ni har svarat ”Ja” på frågan ”Har organisationen inrättat en funktion för innovation?”";
const q17 =
  "Ni har svarat ”Tar avstånd” på påståendet ”Vi är datadrivna genom att använda relevant information.”";

const area = (
  areaNumber: number,
  summary: string,
  recommendations: HCGAnalysisReport["areaAssessments"][number]["recommendations"] = [],
): HCGAnalysisReport["areaAssessments"][number] => ({
  areaName: "x",
  areaNumber,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 40,
  summary,
  keyObservations: [q16, q17],
  recommendations,
  basedOn: ["q16-innovation-function"],
});

const report = (
  areas: HCGAnalysisReport["areaAssessments"],
  collected: HCGAnalysisReport["implementationRecommendations"] = [],
  summary: Partial<HCGAnalysisReport["assessmentSummary"]> = {},
): HCGAnalysisReport => ({
  assessmentSummary: {
    overallLevel: "partial",
    overallScore: 40,
    overallRecommendation: "Era svar tyder på en blandad bild.",
    keyStrengths: [],
    keyGaps: [],
    ...summary,
  },
  areaAssessments: areas,
  implementationRecommendations: collected,
  metadata: { projectName: "x" },
});

describe("dedupeReport — the same sentence is not printed twice", () => {
  it("drops a quoted answer the prose has already shown, keeping the first", () => {
    const out = dedupeReport(
      report([
        area(7, `Era svar tyder på framsyn. ${q16} Det finns mer att säga.`, [
          {
            title: "Vem följer upp?",
            description: `${q16} Det kan vara värt att diskutera uppföljningen.`,
            basedOn: ["q16-innovation-function"],
          },
        ]),
      ]),
    );
    expect(out.areaAssessments[0].summary).toBe(
      `Era svar tyder på framsyn. ${q16} Det finns mer att säga.`,
    );
    expect(out.areaAssessments[0].recommendations[0].description).toBe(
      "Det kan vara värt att diskutera uppföljningen.",
    );
  });

  it("keeps a repeated quote when it is all the text has", () => {
    const out = dedupeReport(
      report([
        area(7, `${q16}`, [
          {
            title: "Vem följer upp?",
            description: q16,
            basedOn: ["q16-innovation-function"],
          },
        ]),
      ]),
    );
    expect(out.areaAssessments[0].recommendations[0].description).toBe(q16);
  });

  it("never touches the code-written observations", () => {
    const out = dedupeReport(report([area(7, `${q16} ${q17}`)]));
    expect(out.areaAssessments[0].keyObservations).toEqual([q16, q17]);
  });

  it("drops a collected point that repeats an area point, and an empty category with it", () => {
    const point = {
      title: "Vem följer upp innovationsarbetet?",
      description: "Era svar tyder på att uppföljningen är öppen.",
      basedOn: ["q16-innovation-function"],
    };
    const out = dedupeReport(
      report(
        [area(7, "Era svar tyder på framsyn.", [point])],
        [
          {
            category: "governance-and-management",
            actions: [{ ...point, relatedAreas: ["7"] }],
          },
          {
            category: "implementation",
            actions: [
              {
                title: "Hur säkrar ni att arbetet fortsätter?",
                description: "Era svar tyder på att detta är öppet.",
                relatedAreas: ["7"],
                basedOn: ["q16-innovation-function"],
              },
            ],
          },
        ],
      ),
    );
    expect(out.implementationRecommendations.map((c) => c.category)).toEqual([
      "implementation",
    ]);
  });
});

describe("dedupeReport — a whole sentence is not printed twice either", () => {
  const sentence =
    "Det kan vara värt att diskutera hur uppföljningen av innovationsarbetet skulle kunna organiseras i praktiken.";

  it("drops a long sentence the report has already printed elsewhere", () => {
    const out = dedupeReport(
      report(
        [
          area(7, `Era svar tyder på framsyn. ${sentence}`, [
            {
              title: "Vem följer upp?",
              description: `${sentence} Vad skulle krävas för att göra det?`,
              basedOn: ["q16-innovation-function"],
            },
          ]),
        ],
        [],
      ),
    );
    expect(out.areaAssessments[0].summary).toBe(
      `Era svar tyder på framsyn. ${sentence}`,
    );
    expect(out.areaAssessments[0].recommendations[0].description).toBe(
      "Vad skulle krävas för att göra det?",
    );
  });

  it("keeps a short repeated phrase, and a repeat that is all the text has", () => {
    const short = "Det kan vara värt att diskutera.";
    const out = dedupeReport(
      report([
        area(7, short, [
          {
            title: "Vem följer upp?",
            description: short,
            basedOn: ["q16-innovation-function"],
          },
        ]),
      ]),
    );
    expect(out.areaAssessments[0].recommendations[0].description).toBe(short);
  });
});

describe("dedupeReport — a collected point that only repeats one already read", () => {
  it("drops it even when its title differs, since nothing of it is new", () => {
    const body =
      "Era svar tyder på att uppföljningen av innovationsarbetet är öppen. Det kan vara värt att diskutera vilka kanaler som skulle kunna bära insikterna vidare.";
    const out = dedupeReport(
      report(
        [
          area(7, "Era svar tyder på framsyn.", [
            {
              title: "Vem följer upp?",
              description: body,
              basedOn: ["q16-innovation-function"],
            },
          ]),
        ],
        [
          {
            category: "governance-and-management",
            actions: [
              {
                title: "Hur bär ni insikterna vidare?",
                description: body,
                relatedAreas: ["7"],
                basedOn: ["q16-innovation-function"],
              },
            ],
          },
        ],
      ),
    );
    expect(out.areaAssessments[0].recommendations[0].description).toBe(body);
    expect(out.implementationRecommendations).toEqual([]);
  });

  it("keeps a collected point that adds a sentence of its own", () => {
    const shared =
      "Era svar tyder på att uppföljningen av innovationsarbetet är öppen just nu.";
    const out = dedupeReport(
      report(
        [
          area(7, "Era svar tyder på framsyn.", [
            {
              title: "Vem följer upp?",
              description: shared,
              basedOn: ["q16-innovation-function"],
            },
          ]),
        ],
        [
          {
            category: "governance-and-management",
            actions: [
              {
                title: "Hur bär ni insikterna vidare?",
                description: `${shared} Vilka kanaler skulle kunna bära insikterna vidare till andra delar av verksamheten?`,
                relatedAreas: ["7"],
                basedOn: ["q16-innovation-function"],
              },
            ],
          },
        ],
      ),
    );
    expect(out.implementationRecommendations[0].actions[0].description).toBe(
      "Vilka kanaler skulle kunna bära insikterna vidare till andra delar av verksamheten?",
    );
  });
});
