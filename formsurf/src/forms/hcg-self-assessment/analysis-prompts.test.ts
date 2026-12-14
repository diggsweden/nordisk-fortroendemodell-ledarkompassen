import { describe, expect, it } from "vitest";

import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import {
  buildAnalysisSystemPrompt,
  buildAreaPrompt,
  buildRepairSystemPrompt,
  buildReviewPrompt,
  buildReviewSystemPrompt,
  buildRewritePrompt,
  buildSentenceKindsPrompt,
  buildSentenceKindsSystemPrompt,
  buildSinglePassPrompt,
  buildSynthesisPrompt,
  sentencesOf,
} from "./analysis-prompts";
import { CLIENT_EXAMPLES, phrasesFor } from "./analysis-register";
import { SENTENCE_KINDS } from "./analysis-review";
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

  it("reports a middle answer as the middle, never as uncertainty or a lack", () => {
    const system = buildAnalysisSystemPrompt("no");
    expect(system).toContain(
      "it is not uncertainty, doubt, hesitation or a lack either",
    );
    expect(system).toContain(
      "report it only as the middle of the scale, in the words of the option the respondents chose",
    );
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

  it("says what the answers leave open is a question, never a not-shown claim about an unasked dimension", () => {
    // A live report had ten discussion points dropped: the writer said
    // "det framgår inte hur X" for dimensions the form never asked, the
    // reviewer flagged them (as it is told to), and the repair could not fix
    // them. The writer and the rewriter now know the form that passes.
    const prompt = buildAreaPrompt({
      principle: principle7,
      researchBrief: "",
      backgroundBrief: "",
      input: withSubmission,
      languageName: "Swedish",
    });
    expect(prompt).toMatch(
      /What is left open, where you name it, is said as a question/,
    );
    // Naming what is open is allowed, never owed: a required "left open"
    // makes the writer speculate when every question was answered.
    expect(prompt).toMatch(
      /may say what the answers leave open, and does not have to/,
    );
    expect(prompt).toMatch(
      /never as "det framgår inte av era svar hur\/vilket\/varför …" about something the form did not ask/,
    );
    expect(buildAnalysisSystemPrompt("sv")).toMatch(
      /it is a question to the organisation, never a claim that the answers do not show something the form never asked/,
    );
    const repair = buildRepairSystemPrompt("sv");
    expect(repair).toMatch(
      /ask it as a question to the organisation about that dimension/,
    );
    expect(repair).toMatch(
      /a rewrite that swaps one for another fails the same rule again/,
    );
  });

  it("keys the rewriter's fixes on the rules the reviewer named, and shows every rule beside a finding", () => {
    const rewrite = buildRewritePrompt({
      locale: "sv",
      strings: [
        {
          path: "summary",
          text: "x",
          findings: [
            {
              category: "grounding",
              term: "unsupported claim",
              excerpt: "…",
              path: "summary",
              rules: ["G4", "R2"],
              note: "n",
            },
            {
              category: "review",
              term: "register",
              excerpt: "…",
              path: "summary",
            },
          ],
        },
      ],
    });
    const repair = buildRepairSystemPrompt("sv");
    expect(repair).toMatch(
      /tagged with every rule it failed; apply the fix for each of them/,
    );
    // Rules live in the system prompt; the user prompt is strings only.
    expect(rewrite).not.toMatch(/G4 \(|Register reminder/);
    for (const rule of [
      "G1, G2",
      "G3",
      "G4",
      "G5",
      "G6",
      "R1",
      "R2",
      "R3",
      "R4",
    ])
      expect(repair).toContain(`\n- ${rule} (`);
    expect(rewrite).toContain('[G4, R2] grounding "unsupported claim" — n');
    expect(rewrite).toContain('review "register"');
    expect(buildReviewSystemPrompt("sv")).toMatch(
      /every rule the string fails — G1 to G6, R1 to R4 — or "none" for a pass/,
    );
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
    expect(prompt.trimEnd()).toMatch(/Register reminder: .*"det saknas/);
  });

  it("closes the synthesis prompt with the substitutions", () => {
    const prompt = buildSynthesisPrompt({
      input: withSubmission,
      areaAssessments: [],
      part: "points",
    });
    expect(prompt.trimEnd()).toMatch(/Register reminder: .*"det saknas/);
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
              category: "review",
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
    expect(prompt).toContain('review "det saknas"');
    expect(buildRepairSystemPrompt("sv")).toMatch(/one rewrite per path/i);
  });

  it("builds a register-only system prompt for the repair, with the language requirement", () => {
    const system = buildRepairSystemPrompt("sv");
    expect(system).toMatch(/## Register/);
    expect(system).toMatch(/## Rewriting/);
    expect(system).toMatch(/Swedish/);
    expect(system).not.toMatch(/What the Compass Is|Research Context/);
    // The client examples teach the writer a voice; a rewrite of two
    // sentences does not need them, and the register is not repeated at the tail.
    expect(system).not.toMatch(/Examples from the client/);
    expect(buildAnalysisSystemPrompt("sv")).toMatch(/Examples from the client/);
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
    // The strings go in the user prompt; what to do with a grounding finding
    // is a rule, and lives with the rules in the system prompt.
    expect(prompt).toMatch(/grounding "framgår det inte av era svar"/);
    const system = buildRepairSystemPrompt("sv");
    expect(system).toMatch(/Work sentence by sentence/);
    expect(system).toMatch(/This is not a paraphrase/);
    expect(system).toMatch(
      /change what the faulty part claims, not how it is worded/,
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
    expect(again.trimEnd()).toMatch(/Register reminder: .*"det saknas/);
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
  const system = buildReviewSystemPrompt("sv");

  it("is one rule set: what is given, how to read a string, grounding, register, pass, answer", () => {
    for (const heading of [
      "## What you are given",
      "## Reading a string",
      "## Grounding",
      "## Register",
      "## Pass",
      "## Answer",
    ])
      expect(system).toContain(heading);
    for (const rule of [
      "G1.",
      "G2.",
      "G3.",
      "G4.",
      "G5.",
      "G6.",
      "R1.",
      "R2.",
      "R3.",
      "R4.",
    ])
      expect(system).toContain(`\n${rule} `);
    // Leftovers of the patched brief this replaced.
    expect(system).not.toMatch(
      /report.s own form|most common fault|deciding first|only then the verdict/,
    );
    expect(system).toMatch(/Exactly one item per path, path copied verbatim/);
  });

  it("names only the tags the submission emits, and says what an untagged answer is", () => {
    expect(system).not.toMatch(/\[choice\]|\[text\]/);
    expect(system).toMatch(
      /An answer with no tag is a named option or the respondents' own words/,
    );
  });

  it("says what the ids are for and that they do not bound the check", () => {
    expect(system).toMatch(
      /take every state from the submission, never from the sentence/,
    );
    expect(system).toMatch(
      /The ids are not the extent of the check — apply every rule below to every string/,
    );
    expect(system).toMatch(
      /A principle's summary and the closing paragraph carry no ids: they rest on all the answers shown/,
    );
    expect(system).toMatch(/G6\. Its declared ids are wrong/);
  });

  it("settles attribution by the opener and never lets the flat-fact rule fire on an attributed string", () => {
    expect(system).toMatch(
      /An attributed string never fails rule G3, whatever follows the opener/,
    );
    expect(system).toMatch(
      /"Ni har svarat att <the statement>" is the attributed form of an agreement/,
    );
    expect(system).toMatch(
      /G3\. It states something about the organisation flatly/,
    );
  });

  it("distinguishes a question from a claim, and a hedged consequence from one stated as fact", () => {
    expect(system).toMatch(/A string is a question when it is phrased as one/);
    expect(system).toMatch(/is never a question, whatever follows it/);
    expect(system).toMatch(
      /is an interpretation, not a claim about the organisation and not a consequence stated as fact/,
    );
    expect(system).toMatch(/R4\. .*states an unhedged consequence as a fact/);
  });

  // Three kinds the reviewer misread in Swedish and Norwegian alike (10.12,
  // the same sentences in both): a hedge after a flat fact passed the fact,
  // a blank or skipped question reported as a no passed as matching its tag,
  // and a correct "the answers do not cover it" failed as G4.
  it("keeps a hedge to its consequence, a blank question unanswered, and a correct not-shown statement a pass", () => {
    expect(system).toMatch(
      /The hedge covers the consequence and nothing before it/,
    );
    expect(system).toMatch(
      /a \[not answered\] or \[skipped\] question as answered at all/,
    );
    expect(system).toMatch(
      /is correct, and passes, when every question about X is \[not answered\] or \[skipped\]/,
    );
  });

  it("fails a not-shown claim about an answered question and about an unasked dimension, and passes the question form", () => {
    expect(system).toMatch(
      /G4\. It says the answers do not show something that they do show, or that was never asked\./,
    );
    // A compressed "the answers show it" was read as "show the practice", so
    // a [no] passed as not shown. The rule names each tag as an answer.
    expect(system).toMatch(
      /A \[no\] or \[low\] is an answer: the answers show a no, and reporting it as not shown is a fault/,
    );
    // A flat statement that happens to match its tag was routed to register.
    expect(system).toMatch(
      /This is grounding, never register, whatever the tag; check every sentence for it/,
    );
    // The mirror for negatives: a bare "X är inte på plats" over a [no] was
    // passed as "attributed by implication".
    expect(system).toMatch(
      /even where it was \[no\] or \[low\] and the negative matches it — the tag never supplies the attribution/,
    );
    expect(system).toMatch(
      /an attributed restatement of an answer that matches its tag — that is R1 at most, never grounding; without attribution it is G3/,
    );
    expect(system).toMatch(
      /reports a gap the respondents were never asked to fill/,
    );
    expect(system).toMatch(
      /a question about something the answers leave open, or about a dimension no question asked/,
    );
  });

  it("carries the nine points the semantic review restored or repaired", () => {
    // 1 ids locate states; the sentence is still read for G4 and G6
    expect(system).toMatch(
      /You still read the sentence to see which question it is about/,
    );
    // 2 the discussion opener is a question only when a question follows
    expect(system).toMatch(
      /followed by a who, how or whether question\. The same opener followed by a measure or a solution is not a question; it is R2/,
    );
    // 3 det saknas / det är oklart: G3 or G4 by what follows
    expect(system).toMatch(
      /about the answers it is G4, about the organisation it is G3/,
    );
    // 4 the G2 hedge clause is conditioned on a claim that they do the thing
    expect(system).toMatch(
      /a hedged claim that the respondents do the thing a \[neutral\] or \[low\] question asked about/,
    );
    // 5 read the question's wording before deciding G4
    expect(system).toMatch(
      /Before deciding either case, read the wording of the question the sentence is about/,
    );
    // 6 near-subject questions still pass
    expect(system).toMatch(
      /however close its subject sounds to something answered/,
    );
    // 7 a collected point may reuse the title
    expect(system).toMatch(
      /the title may be the same question; the description must be new/,
    );
    // 8 the R2 examples
    expect(system).toMatch(/"Hur skulle en fast budget kunna …\?"/);
    // 9 undeclared strings other than summary and closing
    expect(system).toMatch(
      /Any other string without ids: find the question it is about from its text/,
    );
  });

  it("says attribution settles G3 and nothing else, and that an unasked dimension of an answered question is G4, not an uncovered topic", () => {
    // A [yes] written as "börjat reflektera" passed as "attributed and hedged";
    // a "framgår inte hur" over an answered question passed as an uncovered topic.
    expect(system).toMatch(/Attribution settles G3; it settles nothing here/);
    expect(system).toMatch(
      /never a statement that they do not cover some dimension of a question that was answered, which is G4/,
    );
  });

  it("keeps the direction rule, the neutral reading, the enumeration rule and the discussion-point opener", () => {
    expect(system).toMatch(/G2\. It moves the answer's direction or strength/);
    expect(system).toMatch(
      /the only faithful reading of a \[neutral\] is that the respondents neither agreed nor disagreed/,
    );
    expect(system).toMatch(/R1\. It walks through the answers one by one/);
    expect(system).toMatch(
      /"Det kan vara värt att diskutera …" followed by such a question/,
    );
    expect(system).toMatch(/G5\. .*never mentioned/);
  });

  it("shows the reviewer the ids each string rests on, and only those, in the user prompt", () => {
    const prompt = buildReviewPrompt({
      facts: "F",
      strings: [
        { path: "summary", text: "x", basedOn: ["q1-budget-for-involvement"] },
        { path: "recommendations[0].title", text: "y" },
      ],
    });
    expect(prompt).toContain(
      "1. path: summary\n   rests on: q1-budget-for-involvement",
    );
    expect(prompt).toContain("2. path: recommendations[0].title\n<<<STRING>>>");
    expect(prompt).not.toMatch(/grounding fault|om\/hur/);
  });

  it("gives the sentence reader a kind for every sentence, in the report's language, and each string's sentence count", () => {
    const system = buildSentenceKindsSystemPrompt("sv");
    for (const kind of SENTENCE_KINDS) expect(system).toContain(`"${kind}":`);
    // The two kinds a discussion point may not hold, with the report's own phrases.
    expect(system).toMatch(
      /"example": a question or an invitation that goes on to give a way of doing what it asks about/,
    );
    expect(system).toContain('"… till exempel genom att …"');
    expect(system).toContain('"En sådan funktion skulle kunna …"');
    expect(system).toMatch(/A hedge does not make a measure a reading/);
    // What the reviewer's R2 passes, the reader does not call a measure.
    expect(system).toContain('"Hur skulle en fast budget kunna …?"');
    expect(system).toMatch(
      /asking who, how or whether is not saying it should be done/,
    );
    expect(system).toMatch(
      /there may be a need, a challenge or an opportunity, where it does not say that a named measure would meet it/,
    );
    expect(buildSentenceKindsSystemPrompt("no")).toContain(
      '"… for eksempel ved å …"',
    );

    const prompt = buildSentenceKindsPrompt({
      facts: "F",
      locale: "sv",
      strings: [
        {
          path: "recommendations[0].description",
          text: "Ni har svarat att ni testar. Vem hos er följer upp det? Hur ofta?",
          basedOn: ["q3-message-testing"],
        },
      ],
    });
    expect(prompt).toContain(
      "1. path: recommendations[0].description\n   sentences: 3\n<<<STRING>>>",
    );
    expect(prompt).toContain("<<<ANSWERS>>>\nF\n<<<END ANSWERS>>>");
    expect(prompt).not.toContain("rests on");
  });

  it("counts a sentence with a dotted abbreviation in it as one sentence", () => {
    // The segmenter alone ends a sentence after the abbreviation when a
    // capital follows.
    expect(
      sentencesOf(
        "Ni kan samtala om hur, t.ex. Enheten, arbetar. Vem följer upp det?",
        "sv",
      ),
    ).toEqual([
      "Ni kan samtala om hur, t.ex. Enheten, arbetar.",
      "Vem följer upp det?",
    ]);
    expect(
      sentencesOf("Dere kan drøfte hvordan, f.eks. Enheten, arbeider.", "no"),
    ).toHaveLength(1);
    expect(sentencesOf("Det gäller ca. 20 kontor. Vem då?", "sv")).toHaveLength(
      2,
    );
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

describe("the phrases the prompts quote", () => {
  // A live Norwegian report opened sentences "Era svar tyder på at dere …":
  // the writer copied the Swedish examples the prompts quoted.
  const SWEDISH =
    /Ni har svarat|Era svar|framgår inte|Det kan vara värt|Vem hos er|vilket enligt/;
  const withoutClientExamples = (prompt: string) =>
    CLIENT_EXAMPLES.reduce(
      (text, { before, after }) => text.replace(before, "").replace(after, ""),
      prompt,
    );

  it.each(["no", "da", "en", "fi"])(
    "are the report language's own in %s, apart from the client's labelled Swedish examples",
    (locale) => {
      const input: AnalysisInput = { ...legacy, locale };
      const prompts = [
        withoutClientExamples(buildAnalysisSystemPrompt(locale)),
        buildRepairSystemPrompt(locale),
        buildAreaPrompt({
          principle: principle7,
          researchBrief: "R",
          backgroundBrief: "B",
          input,
          languageName: "L",
        }),
        buildSynthesisPrompt({ input, areaAssessments: [], part: "summary" }),
        buildSynthesisPrompt({ input, areaAssessments: [], part: "points" }),
      ];
      for (const prompt of prompts) expect(prompt).not.toMatch(SWEDISH);
    },
  );

  it("tell the writer and the repair to translate the English fallback phrases, only where they are the fallback", () => {
    for (const build of [buildAnalysisSystemPrompt, buildRepairSystemPrompt]) {
      expect(build("fi")).toContain("write their equivalents in Finnish");
      expect(build("is")).toContain("write their equivalents in Icelandic");
      for (const locale of ["sv", "no", "da", "en"]) {
        expect(build(locale)).not.toContain("write their equivalents");
      }
    }
  });

  it("quote Norwegian in Norwegian prompts", () => {
    const p = phrasesFor("no");
    expect(buildAnalysisSystemPrompt("no")).toContain(`"${p.answered} …"`);
    expect(buildRepairSystemPrompt("no")).toContain(`"${p.readAcross} …"`);
  });
});

describe("buildReviewSystemPrompt — the report language's own examples", () => {
  it("quotes Norwegian phrases to a Norwegian report's reviewer, and no Swedish ones", () => {
    const no = buildReviewSystemPrompt("no");
    expect(no).toContain('"Dere har svart at …"');
    expect(no).toContain('"Svarene deres viser ikke om X"');
    expect(no).not.toMatch(/Ni har svarat att|Era svar|framgår inte/);
  });

  it("states the same rules in every language: only the quoted examples differ", () => {
    const unquoted = (brief: string) => brief.replace(/"[^"\n]*"/g, '""');
    expect(unquoted(buildReviewSystemPrompt("no"))).toBe(
      unquoted(buildReviewSystemPrompt("sv")),
    );
  });
});
