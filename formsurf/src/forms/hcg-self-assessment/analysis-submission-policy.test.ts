/**
 * This form's additions to the shared submission format. These assertions used
 * to live in `lib/effect/services/analysis-submission.test.ts`, which meant the
 * framework was tested for one form's register.
 */
import { describe, expect, it } from "vitest";
import { formatSubmission } from "@/lib/effect/services/analysis-submission";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";
import {
  HCG_SUBMISSION_INSTRUCTIONS,
  hcgSubmissionPolicy,
} from "./analysis-submission-policy";

const likert: ResolvedFieldConfig = {
  id: "q17-data-driven-decisions",
  label: "Vi är datadrivna genom att använda relevant information.",
  description: "Bedöm om beslut grundas på data.",
  required: false,
  inputType: "radio",
  sectionKey: "sections.prompt-7",
  section: "Tänk framåt och arbeta proaktivt",
  options: [
    { value: "1", label: "Tar helt avstånd" },
    { value: "2", label: "Tar avstånd" },
    { value: "3", label: "Varken instämmer eller tar avstånd" },
    { value: "4", label: "Instämmer" },
    { value: "5", label: "Instämmer helt" },
  ],
};

const yesNoQ: ResolvedFieldConfig = {
  id: "q12-human-checks",
  label: "Har ni byggt in mänskliga kontroller?",
  required: false,
  inputType: "radio",
  sectionKey: "sections.prompt-5",
  section: "Var effektiv och förutsägbar",
  options: [
    { value: "yes", label: "Ja" },
    { value: "no", label: "Nej" },
    { value: "not-relevant", label: "Inte relevant" },
  ],
};

const description: ResolvedFieldConfig = {
  id: "project-description",
  label: "Vad handlar ditt initiativ om?",
  required: false,
  inputType: "textarea",
  sectionKey: "sections.context",
  section: "Om initiativet",
};

const withPolicy = (
  fieldConfigs: readonly ResolvedFieldConfig[],
  data: Record<string, unknown>,
  locale?: string,
) =>
  formatSubmission({
    fieldConfigs,
    data,
    locale,
    policy: hcgSubmissionPolicy,
  });

describe("hcgSubmissionPolicy — instructions in the legend", () => {
  it("tells the writer the answers are quoted by the system, not to enumerate them, and to name the answer every statement rests on", () => {
    const { legend } = withPolicy([yesNoQ], {});
    expect(legend).toMatch(/quoted verbatim in the report's observations/);
    expect(legend).toMatch(/do not walk through them one by one/i);
    expect(legend).toMatch(/with the register's openers/);
    expect(legend).toMatch(/never state one flatly as a fact/i);
    expect(legend).toMatch(/never split, generalise or extend/i);
  });

  it("keeps every reading rule the flat legend used to carry", () => {
    const { legend } = withPolicy([yesNoQ], {});
    expect(legend).toMatch(
      /\[not answered\]: the answers do not show it; never treat it as the absence or the presence of anything/,
    );
    expect(legend).toMatch(/\[skipped\]: treat it as not answered/);
    expect(legend).toMatch(
      /\[neutral\]: never infer the presence or the absence of anything from it/,
    );
    expect(legend).toMatch(/never an established fact about the organisation/);
  });

  it("keeps the notation legend ahead of them", () => {
    const { legend } = withPolicy([yesNoQ], {});
    expect(legend.indexOf("[not answered]")).toBeLessThan(
      legend.indexOf("with the register's openers"),
    );
  });

  it("puts the option label and the state tag in the prompt, and no ready-made sentence to copy", () => {
    const { prompt } = withPolicy(
      [yesNoQ, likert],
      { "q12-human-checks": "no", "q17-data-driven-decisions": "3" },
      "sv",
    );
    expect(prompt).toContain("Answer: Nej [no]");
    expect(prompt).toContain(
      "Answer: Varken instämmer eller tar avstånd [neutral]",
    );
    expect(prompt).not.toContain("Say it as");
    expect(prompt).not.toContain("Ni har svarat ”");
  });
});

describe("hcgSubmissionPolicy — evidence on each answer", () => {
  it("carries the plain evidence sentence with each option answer, so code can quote it", () => {
    const { sections } = withPolicy(
      [likert, description],
      {
        "q17-data-driven-decisions": "2",
        "project-description": "En pilot.",
      },
      "sv",
    );
    expect(sections.flatMap((s) => s.answers)).toEqual([
      {
        id: "q17-data-driven-decisions",
        state: "low",
        evidence:
          "Ni har svarat ”Tar avstånd” på påståendet ”Vi är datadrivna genom att använda relevant information.”",
        label: "Vi är datadrivna genom att använda relevant information.",
        value: "2",
      },
      {
        id: "project-description",
        state: "text",
        evidence: null,
        label: "Vad handlar ditt initiativ om?",
        value: null,
      },
    ]);
  });

  it("says the respondents did not take a position on a blank statement", () => {
    const { sections } = withPolicy([likert], {}, "sv");
    expect(sections[0].answers[0].evidence).toBe(
      "Ni har inte tagit ställning till påståendet ”Vi är datadrivna genom att använda relevant information.”",
    );
  });

  it("keeps 'inte besvarat frågan' for a blank question", () => {
    const { sections } = withPolicy([yesNoQ], {}, "sv");
    expect(sections[0].answers[0].evidence).toBe(
      "Ni har inte besvarat frågan ”Har ni byggt in mänskliga kontroller?”",
    );
  });

  it("covers every locale this form ships", () => {
    for (const locale of ["sv", "en", "no", "da", "fi", "is"]) {
      const { sections } = withPolicy(
        [yesNoQ],
        { "q12-human-checks": "yes" },
        locale,
      );
      const evidence = sections[0].answers[0].evidence ?? "";
      expect(evidence, locale).toContain("Ja");
      // Only en may be in English; the rest must be localised.
      if (locale !== "en") {
        expect(evidence, locale).not.toContain("You answered");
      }
    }
  });

  it("falls back to English for a locale it has no template for", () => {
    const { sections } = withPolicy(
      [yesNoQ],
      { "q12-human-checks": "yes" },
      "lv",
    );
    expect(sections[0].answers[0].evidence).toBe(
      "You answered “Ja” to the question “Har ni byggt in mänskliga kontroller?”",
    );
  });

  it("carries no evidence when no locale is given", () => {
    const { sections } = withPolicy([likert], {
      "q17-data-driven-decisions": "2",
    });
    expect(sections[0].answers[0].evidence).toBeNull();
  });
});

describe("HCG_SUBMISSION_INSTRUCTIONS", () => {
  it("says what an untagged answer is instead of naming tags the formatter never emits", () => {
    expect(HCG_SUBMISSION_INSTRUCTIONS).toMatch(
      /No tag: a named option or the respondents' own words/,
    );
    expect(HCG_SUBMISSION_INSTRUCTIONS).not.toMatch(/\[choice\]|\[text\]/);
  });
});

describe("not relevant is an answer", () => {
  it("renders untagged, so the label is the answer, while 'don't know' stays skipped", () => {
    const { prompt, sections } = withPolicy([yesNoQ], {
      "q12-human-checks": "not-relevant",
    });
    expect(prompt).toMatch(/Answer: Inte relevant(\n|$)/);
    expect(prompt).not.toContain("Inte relevant [skipped]");
    expect(sections[0].answers[0].state).toBe("choice");
    expect(HCG_SUBMISSION_INSTRUCTIONS).toMatch(
      /not relevant to the respondents is such an answer: report it as what they said, never as a gap/,
    );
  });
});
