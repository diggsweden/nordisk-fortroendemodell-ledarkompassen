import { describe, expect, it } from "vitest";

import type { AnalysisSubmission } from "@/lib/effect/services/analysis-submission";
import {
  notRelevantIn,
  notRelevantPrinciples,
  observationsFor,
  withObservations,
} from "./analysis-observations";

// A submission as FormService.buildAnalysisSubmission builds it, reduced to
// what the observations read: the answer states and evidence sentences.
const q16 =
  "Ni har svarat ”Ja” på frågan ”Har organisationen inrättat en funktion för innovation?”";
const q17 =
  "Ni har svarat ”Tar avstånd” på påståendet ”Vi är datadrivna genom att använda relevant information.”";
const q19 = "Ni har inte besvarat frågan ”Arbetar ni med framtidsscenarier?”";
const q12 =
  "Ni har svarat ”Nej” på frågan ”Har ni byggt in mänskliga kontroller och användaråterkoppling?”";
const q11 =
  "Ni har svarat ”Varken instämmer eller tar avstånd” på påståendet ”Användaren kan enkelt se stegen.”";

const submission: AnalysisSubmission = {
  legend: "LEGEND",
  prompt: "",
  sections: [
    {
      sectionKey: "sections.context",
      title: "Om ditt initiativ",
      text: "",
      answers: [
        {
          id: "project-description",
          label: "Vad handlar ditt initiativ om?",
          state: "text",
          evidence: null,
        },
      ],
    },
    {
      sectionKey: "sections.prompt-5",
      title: "Var effektiv och förutsägbar",
      text: "",
      answers: [
        {
          id: "q12-human-checks",
          label:
            "Har ni byggt in mänskliga kontroller och användaråterkoppling?",
          state: "no",
          evidence: q12,
        },
        {
          id: "q11-upfront-transparency",
          label: "Användaren kan enkelt se stegen.",
          state: "neutral",
          evidence: q11,
        },
      ],
    },
    {
      sectionKey: "sections.prompt-6",
      title: "Säkerställ inkludering",
      text: "",
      answers: [
        {
          id: "q14-inclusion-review",
          label: "Har ni granskat tjänsten ur ett inkluderingsperspektiv?",
          state: "skipped",
          evidence: "Ni har inte besvarat frågan ”Har ni granskat tjänsten …?”",
        },
      ],
    },
    {
      sectionKey: "sections.prompt-7",
      title: "Tänk framåt och arbeta proaktivt",
      text: "",
      answers: [
        {
          id: "q16-innovation-function",
          label: "Har organisationen inrättat en funktion för innovation?",
          state: "yes",
          evidence: q16,
        },
        {
          id: "q17-data-driven-decisions",
          label: "Vi är datadrivna genom att använda relevant information.",
          state: "low",
          evidence: q17,
        },
        {
          id: "q19-future-scenarios",
          label: "Arbetar ni med framtidsscenarier?",
          state: "not-answered",
          evidence: q19,
        },
      ],
    },
    {
      sectionKey: "sections.prompt-4",
      title: "Fråga en gång och återanvänd",
      text: "",
      answers: [
        {
          id: "q8-data-reuse-extent",
          label: "I vilken utsträckning återanvänder ni data?",
          state: "choice",
          evidence:
            "Ni har svarat ”Inte relevant” på frågan ”I vilken utsträckning …?”",
          value: "not-relevant",
        },
        {
          id: "q9-legal-competence",
          label: "Vi har tillgång till juridisk kompetens.",
          state: "choice",
          evidence:
            "Ni har svarat ”Inte relevant” på påståendet ”Vi har tillgång …”",
          value: "not-relevant",
        },
      ],
    },
    {
      sectionKey: "sections.prompt-8",
      title: "Värna integritet och transparens",
      text: "",
      answers: [
        {
          id: "q20-privacy-by-design",
          label: "Vi bygger in integritet från början.",
          state: "not-answered",
          evidence:
            "Ni har inte tagit ställning till påståendet ”Vi bygger in integritet från början.”",
        },
      ],
    },
  ],
};

const area = (areaNumber: number, summary: string) => ({
  areaName: "x",
  areaNumber,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 40,
  summary,
  recommendations: [],
  basedOn: [],
});

describe("observationsFor", () => {
  it("quotes every option question of the principle, answered or blank, in form order", () => {
    expect(observationsFor(submission, "sections.prompt-7")).toEqual([
      q16,
      q17,
      q19,
    ]);
  });

  it("returns nothing for free-text-only sections, unknown sections and missing submissions", () => {
    expect(observationsFor(submission, "sections.context")).toEqual([]);
    expect(observationsFor(submission, "sections.prompt-3")).toEqual([]);
    expect(observationsFor(undefined, "sections.prompt-7")).toEqual([]);
  });
});

describe("withObservations", () => {
  it("fills keyObservations of each area from its principle's answers, by area number", () => {
    const areas = withObservations(
      [area(5, "Era svar …"), area(7, "Era svar …")],
      submission,
    );
    expect(areas[0].keyObservations).toEqual([q12, q11]);
    expect(areas[1].keyObservations).toEqual([q16, q17, q19]);
    expect(areas[1].summary).toBe("Era svar …");
  });

  it("leaves keyObservations empty without a submission", () => {
    expect(
      withObservations([area(7, "…")], undefined)[0].keyObservations,
    ).toEqual([]);
  });

  it("marks a principle as answered only when some question of it has a chosen answer, don't-know included", () => {
    const areas = withObservations(
      [area(7, "…"), area(6, "…"), area(8, "…"), area(3, "…")],
      submission,
    );
    expect(areas[0].answered).toBe(true);
    // Principle 6 has only a skipped ("don't know") answer: still an answer.
    expect(areas[1].answered).toBe(true);
    // Principle 8 has only a blank statement.
    expect(areas[2].answered).toBe(false);
    // Principle 3 is not in the fixture at all.
    expect(areas[3].answered).toBe(false);
  });

  it("says nothing about coverage without a submission", () => {
    expect(withObservations([area(7, "…")], undefined)[0].answered).toBe(false);
  });
});

describe("a principle answered not relevant throughout", () => {
  it("is marked notRelevant and not answered, while a mixed principle is neither", () => {
    const areas = withObservations([area(4, "…"), area(7, "…")], submission);
    // Principle 4: every option question "Inte relevant".
    expect(areas[0].notRelevant).toBe(true);
    expect(areas[0].answered).toBe(false);
    // Principle 7 has rated answers.
    expect(areas[1].notRelevant).toBe(false);
    expect(areas[1].answered).toBe(true);
    expect(notRelevantPrinciples(submission)).toEqual(
      new Set(["sections.prompt-4"]),
    );
    expect(notRelevantIn(undefined, "sections.prompt-4")).toBe(false);
  });
});
