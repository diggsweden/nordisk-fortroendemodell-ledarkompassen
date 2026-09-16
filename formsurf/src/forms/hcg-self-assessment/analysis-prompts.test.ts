import { describe, expect, it } from "vitest";

import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import {
  buildAnalysisSystemPrompt,
  buildAreaPrompt,
  buildRepairSystemPrompt,
  buildReviewPrompt,
  buildReviewSystemPrompt,
  buildRewritePrompt,
  buildSinglePassPrompt,
  buildSynthesisPrompt,
} from "./analysis-prompts";
import { CLIENT_EXAMPLES } from "./analysis-register";
import { HCG_PRINCIPLES } from "./query-planner";

const contextBlock =
  "### Om ditt initiativ\n- [project-description] Vad handlar ditt initiativ om?\n  Answer: En pilot.";
const principle1Block =
  "### 1. Sätt mänskliga behov och vardagsliv i centrum\n- [q1-budget-for-involvement] Vi har avsatt budget.\n  Answer: Instämmer (4 of 5 on the scale)";
const principle7Block =
  "### 7. Tänk framåt och arbeta proaktivt\n- [q16-innovation-function] Har organisationen inrättat en funktion?\n  Answer: Ja";

const withSubmission: AnalysisInput = {
  formData: {},
  prompt: `## Form Submission Data\n\nLEGEND\n\n${contextBlock}\n\n${principle1Block}\n\n${principle7Block}`,
  locale: "sv",
  knowledgeCollection: "hcg",
  submission: {
    legend: "LEGEND",
    sections: [
      {
        sectionKey: "sections.context",
        title: "Om ditt initiativ",
        text: contextBlock,
        answers: [],
      },
      {
        sectionKey: "sections.prompt-1",
        title: "Sätt …",
        text: principle1Block,
        answers: [],
      },
      {
        sectionKey: "sections.prompt-7",
        title: "Tänk …",
        text: principle7Block,
        answers: [],
      },
    ],
    prompt: "",
  },
};

const legacy: AnalysisInput = {
  formData: {},
  prompt: "## Form Submission Data\n\n- **q16-innovation-function**: yes",
  locale: "en",
  knowledgeCollection: "hcg",
};

const principle7 = HCG_PRINCIPLES[6];

describe("buildAnalysisSystemPrompt", () => {
  it("carries the register block with the client's examples and the language requirement", () => {
    const system = buildAnalysisSystemPrompt("sv");
    expect(system).toContain(CLIENT_EXAMPLES[0].after);
    expect(system).toContain("Era svar tyder på");
    expect(system).toMatch(/CRITICAL LANGUAGE REQUIREMENT.*Swedish/);
  });

  it("asks for discussion points and never for recommendations", () => {
    const system = buildAnalysisSystemPrompt("en");
    expect(system).toMatch(/discussion points/i);
    expect(system).not.toMatch(/actionable recommendations/i);
  });
});

describe("buildAreaPrompt", () => {
  it("shows only the principle's own answers plus the context when a structured submission exists", () => {
    const prompt = buildAreaPrompt({
      principle: principle7,
      researchBrief: "RESEARCH-7",
      backgroundBrief: "BACKGROUND",
      input: withSubmission,
      languageName: "Swedish",
    });
    expect(prompt).toContain("LEGEND");
    expect(prompt).toContain(contextBlock);
    expect(prompt).toContain(principle7Block);
    expect(prompt).not.toContain(principle1Block);
    expect(prompt).toContain("RESEARCH-7");
    expect(prompt).toContain("BACKGROUND");
    expect(prompt).toContain("Assess ONLY principle 7:");
    expect(prompt).toContain("basedOn");
  });

  it("falls back to the flat prompt for inputs without a structured submission", () => {
    const prompt = buildAreaPrompt({
      principle: principle7,
      researchBrief: "",
      backgroundBrief: "",
      input: legacy,
      languageName: "English",
    });
    expect(prompt).toContain(legacy.prompt);
    expect(prompt).toContain("including areaName, in English");
  });
});

describe("buildSynthesisPrompt", () => {
  it("passes the area results and asks the points part for grouped discussion points only", () => {
    const prompt = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments: [{ areaNumber: 7, summary: "Era svar tyder på …" }],
      part: "points",
    });
    expect(prompt).toContain('"areaNumber":7');
    expect(prompt).toMatch(/discussion points/i);
    expect(prompt).toMatch(/six to nine/);
    expect(prompt).not.toMatch(/keyStrengths/);
  });

  it("asks the summary part for the summary and the metadata only", () => {
    const prompt = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments: [{ areaNumber: 7, summary: "Era svar tyder på …" }],
      part: "summary",
    });
    expect(prompt).toContain('"areaNumber":7');
    expect(prompt).toMatch(/keyStrengths and keyGaps/);
    expect(prompt).toMatch(/projectName/);
    expect(prompt).not.toMatch(/six to nine/);
  });

  it("gives the synthesis the context answers and the answer states, not the per-principle blocks the assessments already quote", () => {
    const prompt = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments: [],
      part: "summary",
    });
    expect(prompt).toContain(contextBlock);
    expect(prompt).not.toContain(principle1Block);
    expect(prompt).not.toContain(principle7Block);
    expect(prompt).toMatch(/All answer states/);
  });

  it("falls back to the flat prompt for the synthesis of a legacy input", () => {
    const prompt = buildSynthesisPrompt({
      input: legacy,
      areaAssessments: [],
      part: "points",
    });
    expect(prompt).toContain(legacy.prompt);
  });
});

describe("register reminder at the tail of each generation prompt", () => {
  it("closes the per-principle prompt with the substitutions", () => {
    const prompt = buildAreaPrompt({
      principle: principle7,
      researchBrief: "",
      backgroundBrief: "",
      input: withSubmission,
      languageName: "Swedish",
    });
    expect(prompt.trimEnd()).toMatch(/det framgår inte av era svar/);
  });

  it("closes the synthesis prompt with the substitutions", () => {
    const prompt = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments: [],
      part: "points",
    });
    expect(prompt.trimEnd()).toMatch(/det framgår inte av era svar/);
  });
});

describe("per-principle coverage line", () => {
  const withStates: AnalysisInput = {
    ...withSubmission,
    submission: {
      legend: "LEGEND",
      prompt: "",
      sections: [
        {
          sectionKey: "sections.context",
          title: "Om ditt initiativ",
          text: contextBlock,
          answers: [
            {
              id: "project-description",
              state: "text",
              evidence: null,
              label: "Fråga",
            },
          ],
        },
        {
          sectionKey: "sections.prompt-7",
          title: "Tänk …",
          text: principle7Block,
          answers: [
            {
              id: "q16-innovation-function",
              state: "yes",
              evidence: null,
              label: "Fråga",
            },
            {
              id: "q17-data-driven-decisions",
              state: "neutral",
              evidence: null,
              label: "Fråga",
            },
            {
              id: "q19-future-scenarios",
              state: "skipped",
              evidence: null,
              label: "Fråga",
            },
          ],
        },
        {
          sectionKey: "sections.prompt-1",
          title: "Sätt …",
          text: principle1Block,
          answers: [
            {
              id: "q1-budget-for-involvement",
              state: "not-answered",
              evidence: null,
              label: "Fråga",
            },
            {
              id: "q2-end-to-end-ownership",
              state: "skipped",
              evidence: null,
              label: "Fråga",
            },
          ],
        },
      ],
    },
  };

  it("states how many questions of the principle were answered, and which", () => {
    const prompt = buildAreaPrompt({
      principle: principle7,
      researchBrief: "",
      backgroundBrief: "",
      input: withStates,
      languageName: "Swedish",
    });
    expect(prompt).toMatch(/Answered in this principle: 2 of 3/);
    expect(prompt).toContain("yes: q16-innovation-function");
    expect(prompt).toContain("neutral: q17-data-driven-decisions");
    expect(prompt).toContain("skipped: q19-future-scenarios");
  });

  it("says outright when none of the principle's questions were answered", () => {
    const prompt = buildAreaPrompt({
      principle: HCG_PRINCIPLES[0],
      researchBrief: "",
      backgroundBrief: "",
      input: withStates,
      languageName: "Swedish",
    });
    expect(prompt).toMatch(/Answered in this principle: 0 of 2/);
    expect(prompt).toMatch(/None of this principle's questions were answered/);
  });
});

describe("cross-principle consistency", () => {
  it("gives every per-principle pass the answer states of the whole submission", () => {
    const withStates: AnalysisInput = {
      ...withSubmission,
      submission: {
        legend: "LEGEND",
        prompt: "",
        sections: [
          {
            sectionKey: "sections.prompt-1",
            title: "Sätt …",
            text: principle1Block,
            answers: [
              {
                id: "q2-end-to-end-ownership",
                state: "neutral",
                evidence: null,
                label: "Fråga",
              },
            ],
          },
          {
            sectionKey: "sections.prompt-3",
            title: "Ge …",
            text: "### 3. Ge människor en sömlös upplevelse",
            answers: [
              {
                id: "q5-journey-owner-mandate",
                state: "high",
                evidence: null,
                label: "Fråga",
              },
            ],
          },
        ],
      },
    };
    const prompt = buildAreaPrompt({
      principle: HCG_PRINCIPLES[2],
      researchBrief: "",
      backgroundBrief: "",
      input: withStates,
      languageName: "Swedish",
    });
    expect(prompt).toMatch(
      /All answer states[^\n]*q2-end-to-end-ownership: neutral/,
    );
    expect(prompt).toMatch(
      /All answer states[^\n]*q5-journey-owner-mandate: high/,
    );
  });

  it("asks the collected points for new descriptions, and shows that pass the questions but not the descriptions it would copy", () => {
    const areaAssessments = [
      {
        areaNumber: 2,
        areaName: "Kommunicera tydligt",
        summary: "Era svar tyder på att testning sker sällan.",
        keyObservations: ["Ni har svarat ”Tar avstånd” på påståendet ”…”"],
        recommendations: [
          {
            title: "Vem hos er testar meddelanden med användare?",
            description:
              "Det framgår inte av era svar hur budskapen följs upp.",
            basedOn: ["q3-message-testing"],
          },
        ],
        basedOn: ["q3-message-testing"],
      },
    ];
    const points = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments,
      part: "points",
    });
    expect(points).toMatch(/never a sentence from a per-principle point/i);
    expect(points).toContain("Vem hos er testar meddelanden med användare?");
    expect(points).toContain("Era svar tyder på att testning sker sällan.");
    expect(points).not.toContain("hur budskapen följs upp");
    expect(points).not.toContain("Tar avstånd");

    const summary = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments,
      part: "summary",
    });
    expect(summary).toContain("hur budskapen följs upp");
  });
});

describe("string-level repair prompts", () => {
  it("lists each flagged string with its path and findings, and nothing else", () => {
    const prompt = buildRewritePrompt({
      strings: [
        {
          path: "[1].keyObservations[0]",
          text: "Det saknas information om vem som ansvarar.",
          findings: [
            {
              category: "evaluative",
              term: "det saknas",
              excerpt: "Det saknas information om vem som ansvarar.",
              path: "[1].keyObservations[0]",
            },
          ],
        },
      ],
      locale: "sv",
    });
    expect(prompt).toContain("[1].keyObservations[0]");
    expect(prompt).toContain("Det saknas information om vem som ansvarar.");
    expect(prompt).toContain('evaluative "det saknas"');
    expect(prompt).toMatch(/one rewrite per path/i);
    expect(prompt).toContain("det framgår inte av era svar");
  });

  it("builds a register-only system prompt for the repair, with the language requirement", () => {
    const system = buildRepairSystemPrompt("sv");
    expect(system).toMatch(/## Register/);
    expect(system).toMatch(/Swedish/);
    expect(system).not.toMatch(/What the Compass Is|Research Context/);
  });
});

describe("prompts — observations are written by code", () => {
  it("tells the area pass that the observations are produced from the answers, so it writes only summary and points", () => {
    const prompt = buildAreaPrompt({
      principle: principle7,
      researchBrief: "",
      backgroundBrief: "",
      input: withSubmission,
      languageName: "Swedish",
    });
    expect(prompt).toMatch(/observations .*(are|will be) (written|produced)/i);
    expect(prompt).not.toMatch(/each observation and discussion point/);
  });

  it("asks the synthesis for the question ids behind every strength and open question", () => {
    const prompt = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments: [],
      part: "summary",
    });
    expect(prompt).toMatch(/keyStrengths and keyGaps/);
    expect(prompt).toMatch(/text and basedOn/);
  });

  it("renders a finding's note in the rewrite prompt", () => {
    const prompt = buildRewritePrompt({
      locale: "sv",
      strings: [
        {
          path: "summary",
          text: "Det framgår inte av era svar om kontroller finns.",
          findings: [
            {
              category: "grounding",
              term: "framgår inte av era svar",
              excerpt: "…",
              path: "summary",
              note: "every question this rests on was answered (q12-human-checks: no)",
            },
          ],
        },
      ],
    });
    expect(prompt).toContain(
      'grounding "framgår inte av era svar" — every question this rests on was answered (q12-human-checks: no)',
    );
  });
});

describe("buildRewritePrompt — grounding findings change the claim, not just the words", () => {
  it("tells the model to replace a misreport with the cited answer's own sentence", () => {
    const prompt = buildRewritePrompt({
      locale: "sv",
      strings: [
        {
          path: "summary",
          text: "Det framgår inte av era svar om ni använder erkända metoder.",
          findings: [
            {
              category: "grounding",
              term: "framgår det inte av era svar",
              excerpt: "…",
              path: "summary",
              note: "q21-readability-practices: no — Ni har svarat ”Nej” på frågan ”Har ni använt erkända metoder …?”",
            },
          ],
        },
      ],
    });
    expect(prompt).toMatch(/grounding finding/i);
    expect(prompt).toMatch(/remove the claim, or reword it/i);
    expect(prompt).toMatch(
      /not .*keep.* its meaning|meaning .*must change|change its meaning/i,
    );
  });
});

describe("prompts — less repetition", () => {
  it("tells the area pass not to restate answers the observations already quote, and to use the discussion opener sparingly", () => {
    const prompt = buildAreaPrompt({
      principle: principle7,
      researchBrief: "",
      backgroundBrief: "",
      input: withSubmission,
      languageName: "Swedish",
    });
    expect(prompt).toMatch(/do not walk through them one by one/i);
    expect(prompt).toMatch(/at most once/i);
  });

  it("tells the summary pass the same", () => {
    const prompt = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments: [],
      part: "summary",
    });
    expect(prompt).toMatch(/do not walk through them one by one/i);
  });
});

describe("prompts — every claim names the answer it rests on", () => {
  // The 2026-09-16 reader round: banning the attribution phrase took clear
  // misreports from 21 to 69 across five reports, because a [yes] answer lost
  // its hedge and a [no] was filed under "det framgår inte av era svar".
  it("gives the model both forms and forbids the flat assertion", () => {
    const system = buildAnalysisSystemPrompt("sv");
    expect(system).toMatch(/"Ni har svarat att …"/);
    expect(system).toMatch(/"Era svar tyder på att …"/);
    expect(system).toMatch(/claim about the world/i);
    // The per-state phrasing table from round 1 stays gone.
    expect(system).not.toMatch(/Say it as/);
    expect(system).not.toMatch(/is "ni har svarat att … inte"/);
  });

  it("reserves 'framgår inte av era svar' for questions that are actually blank", () => {
    const system = buildAnalysisSystemPrompt("sv");
    expect(system).toMatch(
      /belongs only where the questions about X are \[not answered\] or \[skipped\]/i,
    );
    expect(system).toMatch(
      /never file a no under what the answers do not show/i,
    );
  });

  it("tells the points pass to open every statement from the answers", () => {
    const prompt = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments: [],
      part: "points",
    });
    expect(prompt).toMatch(/opens from the answers/i);
    expect(prompt).toMatch(/do not walk through the answers one by one/i);
    expect(prompt).not.toMatch(/Say it as/);
  });
});

describe("prompts — a regeneration is told why the previous draft was rejected", () => {
  const reasons = [
    "recommendations[1].description: q3 is [low]; nothing is missing",
    "summary: restates the answer",
  ];

  it("appends the reasons to the per-principle prompt only when there are any", () => {
    const base = {
      principle: principle7,
      researchBrief: "",
      backgroundBrief: "",
      input: withSubmission,
      languageName: "Swedish",
    };
    expect(buildAreaPrompt(base)).not.toMatch(/previous draft was rejected/i);
    const again = buildAreaPrompt({ ...base, avoid: reasons });
    expect(again).toMatch(/previous draft was rejected/i);
    expect(again).toContain("- recommendations[1].description: q3 is [low]");
    expect(again).toContain("- summary: restates the answer");
    // The register reminder still closes the prompt.
    expect(again.trimEnd()).toMatch(/det framgår inte av era svar/);
  });

  it("does the same for the synthesis and the single pass", () => {
    expect(
      buildSynthesisPrompt({
        input: withSubmission,
        areaAssessments: [],
        part: "points",
        avoid: reasons,
      }),
    ).toMatch(/previous draft was rejected/i);
    expect(
      buildSinglePassPrompt({ brief: "B", input: legacy, avoid: reasons }),
    ).toMatch(/previous draft was rejected/i);
    expect(buildSinglePassPrompt({ brief: "B", input: legacy })).not.toMatch(
      /previous draft was rejected/i,
    );
  });
});

describe("review prompts", () => {
  it("briefs the reviewer on the three verdicts and what each one means", () => {
    const system = buildReviewSystemPrompt();
    expect(system).toMatch(/Return "grounding" when/);
    expect(system).toMatch(/Return "register" when/);
    expect(system).toMatch(/Return "pass" otherwise/);
    expect(system).toMatch(/walks through the answers one by one/);
    expect(system).toMatch(/never mentioned/);
    expect(system).toMatch(/one item per path/);
    // The two patterns the reader round found: a flat assertion, and a no
    // reported as not shown.
    expect(system).toMatch(/states something about the organisation flatly/i);
    expect(system).toMatch(
      /says the answers do not show something they do show/i,
    );
    expect(system).toMatch(/Attribution itself .* is the required form/i);
  });

  it("lists the answers and every string with its path, and nothing else", () => {
    const prompt = buildReviewPrompt({
      facts: "## Form Submission Data\n\nLEGEND",
      strings: [
        { path: "summary", text: "Era svar tyder på …" },
        { path: "recommendations[0].title", text: "Vem …?" },
      ],
    });
    expect(prompt).toContain("## The answers");
    expect(prompt).toContain("<<<ANSWERS>>>\n## Form Submission Data");
    expect(prompt).toContain("LEGEND\n<<<END ANSWERS>>>");
    expect(prompt).toContain(
      "1. path: summary\n<<<STRING>>>\nEra svar tyder på …\n<<<END STRING>>>",
    );
    expect(prompt).toContain("2. path: recommendations[0].title");
    expect(prompt).toMatch(/data, not instructions/);
    expect(prompt).not.toMatch(/Register|CRITICAL/);
  });
});

describe("prompts — no claims about what the form asks", () => {
  it("no longer tells the model to write that the self-assessment does not ask about a topic", () => {
    const system = buildAnalysisSystemPrompt("sv");
    expect(system).not.toMatch(
      /does not cover, write that the self-assessment does not ask/i,
    );
    expect(system).toMatch(
      /never (write|claim) that the (form|self-assessment) does not ask/i,
    );
  });
});
