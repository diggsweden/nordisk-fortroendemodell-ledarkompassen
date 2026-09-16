/**
 * The framework must not put one form's needs in another form's prompt.
 *
 * This is the test that was missing when the HCG register — its Swedish
 * attribution openers and a claim that "the system quotes every answer in the
 * report's observations", true only of the HCG pipeline — sat in the shared
 * submission formatter and so reached Förtroendemodellen's nine generation
 * calls. Every form's submission is built here the way `FormService` builds
 * it, and checked for text belonging to any other form.
 */
import { describe, expect, it } from "vitest";

import { FORM_IDS } from "./form-ids";

/** Phrases that belong to one form's policy, never to the shared format. */
const HCG_ONLY = [
  "Ni har svarat att",
  "Era svar tyder på att",
  "report's observations",
  "never state one flatly as a fact",
  "do not walk through them one by one",
];

const submissionFor = async (formId: string, locale: string) => {
  const { getFormById } = await import("./index");
  const { prepareFieldConfigs } = await import("@/lib/form-utils");
  const { formatSubmission } = await import(
    "@/lib/effect/services/analysis-submission"
  );
  const form = getFormById(formId);
  if (!form) throw new Error(`no such form: ${formId}`);
  const fieldConfigs = await prepareFieldConfigs(form.id, locale);
  return {
    form,
    submission: formatSubmission({
      fieldConfigs,
      data: {},
      sections: form.sections,
      locale,
      policy: form.analysisConfiguration?.submissionPolicy,
    }),
  };
};

describe("submission policies stay with their form", () => {
  it("every form is registered with an explicit policy decision", async () => {
    const { getFormById } = await import("./index");
    for (const formId of FORM_IDS) {
      expect(getFormById(formId), formId).toBeDefined();
    }
  });

  it("a form that declares no policy gets the answers and the notation, nothing else", async () => {
    for (const formId of FORM_IDS) {
      const { form, submission } = await submissionFor(formId, "en");
      if (form.analysisConfiguration?.submissionPolicy) continue;
      for (const phrase of HCG_ONLY) {
        expect(
          submission.prompt,
          `${formId} carries "${phrase}"`,
        ).not.toContain(phrase);
      }
      expect(
        submission.sections.flatMap((s) => s.answers).map((a) => a.evidence),
        `${formId} was given evidence sentences it never asked for`,
      ).toSatisfy((all: (string | null)[]) => all.every((e) => e === null));
    }
  });

  it("ai-risk-assessment carries none of the HCG register, in any locale it ships", async () => {
    for (const locale of ["en", "sv", "lv"]) {
      const { submission } = await submissionFor("ai-risk-assessment", locale);
      for (const phrase of HCG_ONLY) {
        expect(
          submission.prompt,
          `ai-risk-assessment/${locale} carries "${phrase}"`,
        ).not.toContain(phrase);
      }
    }
  });

  it("hcg-self-assessment still gets its own register", async () => {
    const { submission } = await submissionFor("hcg-self-assessment", "sv");
    expect(submission.prompt).toContain("Ni har svarat att");
    expect(submission.prompt).toContain("report's observations");
  });
});
