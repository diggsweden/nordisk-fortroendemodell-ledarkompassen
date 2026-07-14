import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { getFormById } from "@/forms";

import { localeErrorMap, validateFormData } from "./validate-form-data";

/**
 * Server-side validation localization. Exercises the real submit path:
 * FormData → formDataToSchemaInput → safeParse with the locale error map →
 * SchemaError issues. validateFormData needs no services (R = never), so
 * the Effects run directly — no layers, no runtime.
 *
 * Uses the wizard form (the client-schema pilot) so these assertions pin
 * server/client message parity for the same invalid input.
 */

const FORM_ID = "wizard-hcg-self-assessment";

/** Valid context fields; question radios absent (unchecked = missing in FormData). */
function wizardFormData(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set("project-description", "A citizen-facing permit service");
  formData.set("target-audience", "Small business owners");
  formData.set("role-in-organization", "Service designer");
  for (const [key, value] of Object.entries(overrides)) {
    formData.set(key, value);
  }
  return formData;
}

async function validationIssues(
  locale: string,
  overrides: Record<string, string>,
) {
  const form = getFormById(FORM_ID, locale);
  if (!form) throw new Error(`form ${FORM_ID} missing for locale ${locale}`);

  const errorMap = await Effect.runPromise(localeErrorMap(locale, FORM_ID));
  const schemaError = await Effect.runPromise(
    validateFormData(wizardFormData(overrides), form, errorMap).pipe(
      Effect.flip,
    ),
  );
  return schemaError.issues ?? [];
}

describe("validateFormData localization", () => {
  it("reports the localized required message for an empty required field", async () => {
    const issues = await validationIssues("sv", {
      "project-description": "",
    });

    const issue = issues.find((i) => i.path === "project-description");
    expect(issue?.message).toBe("Detta fält är obligatoriskt");
  });

  it("reports the localized all-or-nothing message for a partial principle", async () => {
    // q3 answered, q4 absent — same principle (prompt-2).
    const issues = await validationIssues("sv", {
      "q3-message-testing": "4",
    });

    const issue = issues.find((i) => i.path === "q4-plain-language");
    expect(issue?.message).toBe(
      "Besvara alla frågor i denna princip, eller lämna hela principen tom.",
    );
  });

  it("falls back to no error map when the translator cannot load", async () => {
    const errorMap = await Effect.runPromise(
      localeErrorMap("sv", "no-such-form"),
    );
    expect(errorMap).toBeUndefined();
  });
});
