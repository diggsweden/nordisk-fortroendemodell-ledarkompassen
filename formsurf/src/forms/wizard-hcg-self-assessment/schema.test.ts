import { describe, expect, it } from "vitest";

import { getSectionFieldMap } from "@/lib/schemas/types";
import { wizardHcgSelfAssessmentSchema } from "./schema";

const validContext = {
  "project-description": "A digital service",
  "target-audience": "Citizens",
  "role-in-organization": "CTO",
};

const ALL_OR_NOTHING_MESSAGE = "Please answer all questions";

describe("wizardHcgSelfAssessmentSchema all-or-nothing sections", () => {
  it("accepts fully blank principles", () => {
    const result = wizardHcgSelfAssessmentSchema.safeParse(validContext);
    expect(result.success).toBe(true);
  });

  it("accepts a fully answered principle", () => {
    const result = wizardHcgSelfAssessmentSchema.safeParse({
      ...validContext,
      "q3-message-testing": "4",
      "q4-plain-language": "5",
    });
    expect(result.success).toBe(true);
  });

  it("rejects a partially answered principle, flagging ALL unanswered fields", () => {
    // prompt-1 has three fields — answering only one must flag both others.
    const result = wizardHcgSelfAssessmentSchema.safeParse({
      ...validContext,
      "q1-budget-for-involvement": "4",
      // q2-end-to-end-ownership and q17-data-driven-decisions missing — same section
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((i) => i.path[0]);
    expect(paths).toContain("q2-end-to-end-ownership");
    expect(paths).toContain("q17-data-driven-decisions");
  });

  it("does not apply all-or-nothing to the context section", () => {
    // Context fields are individually required — missing one must yield a
    // required error on that field, not an all-or-nothing message.
    const result = wizardHcgSelfAssessmentSchema.safeParse({
      "project-description": "x",
      "target-audience": "y",
      // role-in-organization missing
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((i) => i.path[0]);
    expect(paths).toContain("role-in-organization");
    const allOrNothingIssues = result.error?.issues.filter((i) =>
      i.message.includes(ALL_OR_NOTHING_MESSAGE),
    );
    expect(allOrNothingIssues).toEqual([]);
  });
});

describe("wizard-hcg section membership", () => {
  it("derives the full section map from the registry (all 9 sections, 25 fields)", () => {
    const map = getSectionFieldMap(wizardHcgSelfAssessmentSchema);
    const all = Object.values(map).flat();
    expect(all).toHaveLength(25);
    // Back-port fidelity guard: pin the exact section → field mapping.
    expect(map).toEqual({
      "sections.context": [
        "project-description",
        "target-audience",
        "role-in-organization",
      ],
      "sections.prompt-1": [
        "q1-budget-for-involvement",
        "q2-end-to-end-ownership",
        "q17-data-driven-decisions",
      ],
      "sections.prompt-2": ["q3-message-testing", "q4-plain-language"],
      "sections.prompt-3": [
        "q5-journey-owner-mandate",
        "q6-no-repeat-information",
        "q7-consistent-experience",
      ],
      "sections.prompt-4": [
        "q8-data-reuse-extent",
        "q9-legal-competence",
        "q10-data-quality-budget",
      ],
      "sections.prompt-5": [
        "q11-upfront-transparency",
        "q12-human-checks",
        "q13-journey-owner-budget",
      ],
      "sections.prompt-6": [
        "q14-stakeholder-cooperation",
        "q15-offline-routes",
      ],
      "sections.prompt-7": ["q16-innovation-function", "q19-future-scenarios"],
      "sections.prompt-8": [
        "q20-service-explanation",
        "q21-readability-practices",
        "q22-privacy-info-available",
        "q18-user-opt-out",
      ],
    });
  });

  it("the all-or-nothing exclusion targets a real section in the derived map", () => {
    // Guards ALL_OR_NOTHING_EXCLUDED against typos/renames turning the
    // exclusion into a silent no-op: "sections.context" must exist as a key
    // of the derived map.
    const map = getSectionFieldMap(wizardHcgSelfAssessmentSchema);
    expect(Object.keys(map)).toContain("sections.context");
  });
});
