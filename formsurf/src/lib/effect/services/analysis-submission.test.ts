import { describe, expect, it } from "vitest";

import type { FormSectionDef } from "@/forms/types";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";
import { formatSubmission } from "./analysis-submission";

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
    { value: "dont-know", label: "Vet inte" },
    { value: "not-relevant", label: "Inte relevant" },
  ],
};

const lettered: ResolvedFieldConfig = {
  id: "q9-legal-competence",
  label: "Vi har tillgång till juridisk kompetens.",
  required: false,
  inputType: "radio",
  sectionKey: "sections.prompt-4",
  section: "Fråga en gång och återanvänd",
  options: [
    { value: "a", label: "Vi har inte definierat den rättsliga grunden." },
    { value: "b", label: "Vi har identifierat den rättsliga grunden." },
    { value: "c", label: "Vi håller på att utveckla samtyckehantering." },
    { value: "d", label: "Vi har skapat samtyckehantering." },
    { value: "e", label: "Vi har fullt ut definierat allt." },
    { value: "not-relevant", label: "Inte relevant" },
  ],
};

const groups: ResolvedFieldConfig = {
  id: "affected-groups",
  label: "Vilka grupper påverkas?",
  required: true,
  inputType: "checkbox-group",
  sectionKey: "sections.prompt-6",
  section: "Säkerställ inkludering",
  options: [
    { value: "children", label: "Barn" },
    { value: "elderly", label: "Äldre" },
    { value: "none", label: "Inga", exclusive: true },
  ],
};

const description: ResolvedFieldConfig = {
  id: "project-description",
  label: "Vad handlar ditt initiativ om?",
  required: false,
  inputType: "textarea",
  sectionKey: "sections.context",
  section: "Om ditt initiativ",
};

const sections: FormSectionDef[] = [
  { key: "sections.context", numbered: false },
  { key: "sections.prompt-4" },
  { key: "sections.prompt-6" },
  { key: "sections.prompt-7" },
];

describe("formatSubmission — answers", () => {
  it("shows the chosen option label and its tag, not its position on the scale", () => {
    const { prompt } = formatSubmission({
      fieldConfigs: [likert],
      data: { "q17-data-driven-decisions": "4" },
    });
    expect(prompt).toContain("Answer: Instämmer [high]");
  });

  it("shows the chosen option label for lettered options, and nothing else", () => {
    const { prompt } = formatSubmission({
      fieldConfigs: [lettered],
      data: { "q9-legal-competence": "c" },
    });
    expect(prompt).toMatch(
      /Answer: Vi håller på att utveckla samtyckehantering\.(\n|$)/,
    );
  });

  it("shows skip options by label only, without a scale position", () => {
    const { prompt } = formatSubmission({
      fieldConfigs: [likert],
      data: { "q17-data-driven-decisions": "dont-know" },
    });
    expect(prompt).toContain("Answer: Vet inte");
    expect(prompt).not.toContain("on the scale");
  });

  it("marks questions the respondent left blank", () => {
    const { prompt } = formatSubmission({
      fieldConfigs: [likert],
      data: {},
    });
    expect(prompt).toContain("[q17-data-driven-decisions]");
    expect(prompt).toContain("Answer: (not answered)");
  });

  it("joins checkbox-group labels", () => {
    const { prompt } = formatSubmission({
      fieldConfigs: [groups],
      data: { "affected-groups": ["children", "elderly"] },
    });
    expect(prompt).toContain("Answer: Barn, Äldre");
  });

  it("includes the question id, label and help text", () => {
    const { prompt } = formatSubmission({
      fieldConfigs: [likert],
      data: { "q17-data-driven-decisions": "4" },
    });
    expect(prompt).toContain(
      "- [q17-data-driven-decisions] Vi är datadrivna genom att använda relevant information.",
    );
    expect(prompt).toContain("Help text: Bedöm om beslut grundas på data.");
  });

  it("passes free text through unchanged", () => {
    const { prompt } = formatSubmission({
      fieldConfigs: [description],
      data: { "project-description": "En pilot för proaktiva tjänster." },
    });
    expect(prompt).toContain("Answer: En pilot för proaktiva tjänster.");
  });
});

describe("formatSubmission — structure", () => {
  it("groups fields under numbered section headings in form order", () => {
    const result = formatSubmission({
      fieldConfigs: [likert, lettered, groups, description],
      data: {},
      sections,
    });
    expect(result.sections.map((s) => s.sectionKey)).toEqual([
      "sections.context",
      "sections.prompt-4",
      "sections.prompt-6",
      "sections.prompt-7",
    ]);
    expect(result.sections[0].text).toMatch(/^### Om ditt initiativ\n/);
    expect(result.sections[1].text).toMatch(
      /^### 1\. Fråga en gång och återanvänd\n/,
    );
    expect(result.sections[3].text).toMatch(
      /^### 3\. Tänk framåt och arbeta proaktivt\n/,
    );
  });

  it("omits sections that have no fields", () => {
    const result = formatSubmission({
      fieldConfigs: [likert],
      data: {},
      sections,
    });
    expect(result.sections.map((s) => s.sectionKey)).toEqual([
      "sections.prompt-7",
    ]);
  });

  it("produces one unnamed block when the form has no sections", () => {
    const result = formatSubmission({
      fieldConfigs: [likert, description],
      data: {},
    });
    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].sectionKey).toBeNull();
    expect(result.sections[0].text).not.toContain("###");
  });

  it("opens the prompt with the heading and the legend, then the sections", () => {
    const result = formatSubmission({
      fieldConfigs: [likert],
      data: { "q17-data-driven-decisions": "dont-know" },
      sections,
    });
    expect(result.prompt.startsWith("## Form Submission Data\n\n")).toBe(true);
    expect(result.legend).toMatch(/not answered/);
    expect(result.legend).toMatch(/\[skipped\]/);
    expect(result.prompt).toContain(result.legend);
    expect(result.prompt.indexOf(result.legend)).toBeLessThan(
      result.prompt.indexOf("### 3."),
    );
  });
});

describe("formatSubmission — answer states", () => {
  const yesNo: ResolvedFieldConfig = {
    id: "q16-innovation-function",
    label: "Har organisationen inrättat en funktion för innovation?",
    required: false,
    inputType: "radio",
    sectionKey: "sections.prompt-7",
    section: "Tänk framåt och arbeta proaktivt",
    options: [
      { value: "yes", label: "Ja" },
      { value: "no", label: "Nej" },
      { value: "not-relevant", label: "Inte relevant" },
    ],
  };

  it("tags disagreement, neutrality and agreement on a five-step scale", () => {
    const tag = (value: string) =>
      formatSubmission({
        fieldConfigs: [likert],
        data: { "q17-data-driven-decisions": value },
      }).prompt;
    expect(tag("2")).toContain("Answer: Tar avstånd [low]");
    expect(tag("3")).toContain(
      "Answer: Varken instämmer eller tar avstånd [neutral]",
    );
    expect(tag("5")).toContain("Answer: Instämmer helt [high]");
  });

  it("tags yes, no and blank answers", () => {
    const tag = (data: Record<string, unknown>) =>
      formatSubmission({ fieldConfigs: [yesNo], data }).prompt;
    expect(tag({ "q16-innovation-function": "yes" })).toContain(
      "Answer: Ja [yes]",
    );
    expect(tag({ "q16-innovation-function": "no" })).toContain(
      "Answer: Nej [no]",
    );
    expect(tag({})).toContain("Answer: (not answered) [not answered]");
  });

  it("reads a chosen option as an answer unless the form says it means nothing", () => {
    const data = { "q16-innovation-function": "not-relevant" };
    // No policy: the framework has no opinion about what an option value means.
    const plain = formatSubmission({ fieldConfigs: [yesNo], data });
    expect(plain.prompt).toContain("Answer: Inte relevant");
    expect(plain.sections[0].answers[0].state).toBe("choice");
    // The form declares it: only then is it "no information".
    expect(
      formatSubmission({
        fieldConfigs: [yesNo],
        data,
        policy: { skipValues: ["not-relevant"] },
      }).prompt,
    ).toContain("Answer: Inte relevant [skipped]");
  });

  it("does not tag free text or lettered choices", () => {
    const { prompt } = formatSubmission({
      fieldConfigs: [description, lettered],
      data: {
        "project-description": "En pilot.",
        "q9-legal-competence": "c",
      },
    });
    expect(prompt).toContain("Answer: En pilot.\n");
    expect(prompt).toMatch(
      /Answer: Vi håller på att utveckla samtyckehantering\.(\n|$)/,
    );
    expect(prompt).not.toMatch(/samtyckehantering\. \[/);
    expect(prompt).not.toMatch(/En pilot\. \[/);
  });

  it("lists each section's answer states so a pipeline can compute coverage", () => {
    const result = formatSubmission({
      fieldConfigs: [likert, yesNo],
      data: { "q17-data-driven-decisions": "3" },
      sections,
    });
    expect(result.sections[0].answers).toEqual([
      {
        id: "q17-data-driven-decisions",
        state: "neutral",
        evidence: null,
        label: "Vi är datadrivna genom att använda relevant information.",
        value: "3",
      },
      {
        id: "q16-innovation-function",
        state: "not-answered",
        evidence: null,
        label: yesNo.label,
        value: null,
      },
    ]);
  });

  it("explains every state and its required phrasing in the legend", () => {
    const { legend } = formatSubmission({ fieldConfigs: [likert], data: {} });
    for (const state of [
      "[not answered]",
      "[skipped]",
      "[no]",
      "[low]",
      "[neutral]",
      "[yes]",
      "[high]",
    ]) {
      expect(legend).toContain(state);
    }
  });

  it("keeps writing rules out of the legend — those belong to a form's policy", () => {
    const { legend, prompt } = formatSubmission({
      fieldConfigs: [likert],
      data: {},
      locale: "sv",
    });
    expect(legend).not.toMatch(/Ni har svarat att/);
    expect(legend).not.toMatch(/never state one flatly as a fact/i);
    expect(legend).not.toMatch(/report's observations/);
    expect(prompt).not.toMatch(/Ni har svarat att/);
  });

  it("carries no evidence sentence when the form declares no policy", () => {
    const { sections } = formatSubmission({
      fieldConfigs: [likert],
      data: { "q17-data-driven-decisions": "2" },
      locale: "sv",
    });
    expect(sections[0].answers[0].evidence).toBeNull();
  });
});

describe("formatSubmission — the chosen value", () => {
  it("carries the stored option value beside the state, and null for free text or a blank", () => {
    const { sections } = formatSubmission({
      fieldConfigs: [likert, description],
      data: {
        "q17-data-driven-decisions": "3",
        "project-description": "En pilot.",
      },
    });
    const byId = new Map(
      sections.flatMap((s) => s.answers).map((a) => [a.id, a.value] as const),
    );
    expect(byId.get("q17-data-driven-decisions")).toBe("3");
    expect(byId.get("project-description")).toBeNull();
    const blank = formatSubmission({ fieldConfigs: [likert], data: {} });
    expect(blank.sections[0].answers[0].value).toBeNull();
  });
});
