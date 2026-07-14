import { describe, expect, it } from "vitest";

import { clientSchemas } from "./client-schemas";

/**
 * The client schemas validate RHF values, where untouched text inputs are
 * "" and untouched radio groups are null (the server parses FormData,
 * where unchecked inputs are simply absent → undefined). The registry
 * must normalize both to undefined before parsing, or optional enums
 * reject untouched radios with a raw "Invalid option" error before the
 * all-or-nothing superRefine ever sees them.
 */

const schema = clientSchemas["wizard-hcg-self-assessment"];

const QUESTION_FIELDS = [
  "q1-budget-for-involvement",
  "q2-end-to-end-ownership",
  "q3-message-testing",
  "q4-plain-language",
  "q5-journey-owner-mandate",
  "q6-no-repeat-information",
  "q7-consistent-experience",
  "q8-data-reuse-extent",
  "q9-legal-competence",
  "q10-data-quality-budget",
  "q11-upfront-transparency",
  "q12-human-checks",
  "q13-journey-owner-budget",
  "q14-stakeholder-cooperation",
  "q15-offline-routes",
  "q16-innovation-function",
  "q17-data-driven-decisions",
  "q18-user-opt-out",
  "q19-future-scenarios",
  "q20-service-explanation",
  "q21-readability-practices",
  "q22-privacy-info-available",
] as const;

const CONTEXT_FIELDS = [
  "project-description",
  "target-audience",
  "role-in-organization",
] as const;

/**
 * RHF-shaped values: valid context (text inputs), every question radio
 * group untouched (null — RHF's live representation, seen via fiber
 * inspection; "" is the text-input equivalent).
 */
function rhfValues(
  overrides: Record<string, string | null> = {},
): Record<string, string | null> {
  const values: Record<string, string | null> = {
    "project-description": "A citizen-facing permit service",
    "target-audience": "Small business owners",
    "role-in-organization": "Service designer",
  };
  for (const field of QUESTION_FIELDS) {
    values[field] = null;
  }
  return { ...values, ...overrides };
}

/** Asserts the q4 issue is the all-or-nothing message, not a raw enum error. */
function expectAllOrNothingOnQ4(values: Record<string, string | null>) {
  const result = schema?.safeParse(values);

  expect(result?.success).toBe(false);
  const q4Issues =
    result?.error?.issues.filter((i) => i.path[0] === "q4-plain-language") ??
    [];
  expect(q4Issues).toHaveLength(1);
  expect(q4Issues[0].message).toContain("Please answer all questions");
  expect(q4Issues[0].message).not.toContain("Invalid option");
}

describe("clientSchemas wizard-hcg-self-assessment", () => {
  it("reports the all-or-nothing message on a partial principle (null radio)", () => {
    // q3 answered, q4 untouched (null) — same principle (prompt-2).
    expectAllOrNothingOnQ4(rhfValues({ "q3-message-testing": "4" }));
  });

  it("reports the all-or-nothing message on a partial principle (empty-string variant)", () => {
    expectAllOrNothingOnQ4(
      rhfValues({ "q3-message-testing": "4", "q4-plain-language": "" }),
    );
  });

  it("accepts fully blank principles (all questions untouched)", () => {
    const result = schema?.safeParse(rhfValues());
    expect(result?.success).toBe(true);
  });

  it("rejects untouched required context fields", () => {
    const result = schema?.safeParse(
      rhfValues({
        "project-description": "",
        "target-audience": "",
        "role-in-organization": "",
      }),
    );

    expect(result?.success).toBe(false);
    const errorPaths = result?.error?.issues.map((i) => i.path[0]) ?? [];
    for (const field of CONTEXT_FIELDS) {
      expect(errorPaths).toContain(field);
    }
  });
});
