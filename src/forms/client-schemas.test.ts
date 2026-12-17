import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import { createI18nErrorMap } from "@/lib/schemas/validation";
import en from "@/messages/en.json";
import sv from "@/messages/sv.json";

import { clientSchemas } from "./client-schemas";

/**
 * The client schemas validate RHF values, where untouched text inputs are
 * "" and untouched radio groups are null (the server parses FormData,
 * where unchecked inputs are simply absent → undefined). The registry
 * must normalize both to undefined before parsing, or optional enums
 * reject untouched radios with a raw "Invalid option" error before the
 * all-or-nothing superRefine ever sees them.
 */

const schema = clientSchemas["hcg-self-assessment"];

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

/**
 * Production parses always attach the i18n error map (client resolver and
 * server action alike), so the tests do too — the all-or-nothing custom
 * issue carries only an i18nKey param and has no message without the map.
 */
function makeErrorMap(locale: string, messages: typeof en) {
  return createI18nErrorMap(
    createTranslator({
      locale,
      messages,
      onError(error) {
        throw error;
      },
    }),
  );
}

const enErrorMap = makeErrorMap("en", en);

/** Asserts the q4 issue is the all-or-nothing message, not a raw enum error. */
function expectAllOrNothingOnQ4(values: Record<string, string | null>) {
  const result = schema?.safeParse(values, { error: enErrorMap });

  expect(result?.success).toBe(false);
  const q4Issues =
    result?.error?.issues.filter((i) => i.path[0] === "q4-plain-language") ??
    [];
  expect(q4Issues).toHaveLength(1);
  expect(q4Issues[0].message).toContain("Please answer all questions");
  expect(q4Issues[0].message).not.toContain("Invalid option");
}

describe("clientSchemas hcg-self-assessment", () => {
  it("reports the all-or-nothing message on a partial principle (null radio)", () => {
    // q3 answered, q4 untouched (null) — same principle (prompt-2).
    expectAllOrNothingOnQ4(rhfValues({ "q3-message-testing": "4" }));
  });

  it("reports the all-or-nothing message on a partial principle (empty-string variant)", () => {
    expectAllOrNothingOnQ4(
      rhfValues({ "q3-message-testing": "4", "q4-plain-language": "" }),
    );
  });

  it("localizes the all-or-nothing message through the i18n error map", () => {
    const result = schema?.safeParse(rhfValues({ "q3-message-testing": "4" }), {
      error: makeErrorMap("sv", sv),
    });

    expect(result?.success).toBe(false);
    const q4Issue = result?.error?.issues.find(
      (i) => i.path[0] === "q4-plain-language",
    );
    expect(q4Issue?.message).toBe(
      "Besvara alla frågor i denna princip, eller lämna hela principen tom.",
    );
  });

  it("localizes required context fields through the i18n error map", () => {
    const result = schema?.safeParse(rhfValues({ "project-description": "" }), {
      error: makeErrorMap("sv", sv),
    });

    expect(result?.success).toBe(false);
    const issue = result?.error?.issues.find(
      (i) => i.path[0] === "project-description",
    );
    expect(issue?.message).toBe("Detta fält är obligatoriskt");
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

  it("keeps empty required strings as '' so they fail min-length, not the type check", () => {
    // Required text/textarea fields are NOT normalized to undefined (only
    // radio/select are), so an empty textarea hits .min(1) with a "too
    // small" message — matching the server (FormData holds it as ""), not
    // the "expected string, received undefined" the blanket coercion gave.
    const result = schema?.safeParse(rhfValues({ "project-description": "" }));

    expect(result?.success).toBe(false);
    const issue = result?.error?.issues.find(
      (i) => i.path[0] === "project-description",
    );
    // too_small = the value reached .min(1) as a string; invalid_type would
    // mean it was coerced to undefined and failed the type check instead.
    expect(issue?.code).toBe("too_small");
  });
});

/**
 * ai-risk-assessment: unlike HCG, almost every field is REQUIRED. The
 * client schema must still normalize RHF's radio/select sentinels
 * (""/null → undefined) so an unanswered field maps to the "required"
 * message — matching the server, where the key is absent from FormData —
 * instead of a raw "Invalid option" enum error.
 */
const airaSchema = clientSchemas["ai-risk-assessment"];

/** A fully and validly answered ai-risk-assessment form (RHF-shaped). */
function airaValidValues(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    "organization-number": "556000-1234",
    "organization-name": "Test Organisation AB",
    "ai-system-name": "Test AI System",
    "ai-system-url": "",
    "ai-system-type": ["nlp"],
    "affected-groups": ["general-public"],
    "users-informed": "yes",
    "data-usage-lawful": "yes",
    "sensitive-data-processed": "no",
    "social-scoring": "no",
    "biometric-identification": "no",
    "system-used-in": ["education"],
    "license-requirements": "no",
    "organization-responsibility": "yes",
    "system-components": "yes",
    "security-analysis": "yes",
    "data-sharing-third-party": "no",
    "data-sharing-misuse": "no",
    "data-availability": "continuous",
    "data-storage": ["own-servers"],
    "data-protection-methods": ["encryption"],
    "data-retention": "yes",
    "collection-bias": "no",
    "automatic-updates": "no",
    "reproducible-results": "yes",
    "training-measurements": ["accuracy-score"],
    "user-testing": "yes",
    "traceability-monitoring": "yes",
    "malfunction-planning": "yes",
    "system-optimization": "yes",
    "ai-interaction-notification": "yes",
    "ai-content-notification": "yes",
    "decision-making-used": "yes",
    "system-explainability": "yes",
    "decision-making": "assisted",
    "decision-notification": "yes",
    ...overrides,
  };
}

describe("clientSchemas ai-risk-assessment", () => {
  it("is registered", () => {
    expect(airaSchema).toBeDefined();
  });

  it("accepts a fully answered form", () => {
    const result = airaSchema?.safeParse(airaValidValues(), {
      error: enErrorMap,
    });
    expect(result?.success).toBe(true);
  });

  it("maps an untouched required radio (null) to the required message", () => {
    const result = airaSchema?.safeParse(
      airaValidValues({ "users-informed": null }),
      { error: enErrorMap },
    );

    expect(result?.success).toBe(false);
    const issue = result?.error?.issues.find(
      (i) => i.path[0] === "users-informed",
    );
    expect(issue?.message).toBe("This field is required");
  });

  it("maps an empty-string required select to the required message, not an enum error", () => {
    const result = airaSchema?.safeParse(
      airaValidValues({ "data-availability": "" }),
      { error: enErrorMap },
    );

    expect(result?.success).toBe(false);
    const issue = result?.error?.issues.find(
      (i) => i.path[0] === "data-availability",
    );
    expect(issue?.message).toBe("This field is required");
    expect(issue?.message).not.toContain("Invalid option");
  });

  it("localizes the required message through the i18n error map (sv)", () => {
    const result = airaSchema?.safeParse(
      airaValidValues({ "users-informed": null }),
      { error: makeErrorMap("sv", sv) },
    );

    expect(result?.success).toBe(false);
    const issue = result?.error?.issues.find(
      (i) => i.path[0] === "users-informed",
    );
    expect(issue?.message).toBe("Detta fält är obligatoriskt");
  });
});
