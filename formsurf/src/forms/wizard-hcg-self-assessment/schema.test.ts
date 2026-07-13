import { describe, expect, it } from "vitest";

import { getSectionFieldMap } from "@/lib/schemas/types";
import {
  wizardHcgBaseSchemaForTests,
  wizardHcgSelfAssessmentSchema,
} from "./schema";

const validContext = {
  "project-description": "A digital service",
  "target-audience": "Citizens",
  "role-in-organization": "CTO",
};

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

  it("rejects a partially answered principle, flagging unanswered fields", () => {
    const result = wizardHcgSelfAssessmentSchema.safeParse({
      ...validContext,
      "q3-message-testing": "4",
      // q4-plain-language missing — same section
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((i) => i.path[0]);
    expect(paths).toContain("q4-plain-language");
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
  });
});

describe("wizard-hcg section membership", () => {
  it("every field declares a sectionKey (derived map covers all 25 fields)", () => {
    const map = getSectionFieldMap(wizardHcgBaseSchemaForTests);
    const all = Object.values(map).flat();
    expect(all).toHaveLength(25);
    expect(map["sections.prompt-1"]).toEqual([
      "q1-budget-for-involvement",
      "q2-end-to-end-ownership",
      "q17-data-driven-decisions",
    ]);
    expect(map["sections.prompt-8"]).toEqual([
      "q20-service-explanation",
      "q21-readability-practices",
      "q22-privacy-info-available",
      "q18-user-opt-out",
    ]);
  });
});
