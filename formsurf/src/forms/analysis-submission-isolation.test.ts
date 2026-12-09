// @vitest-environment node
/**
 * The framework must not put one form's needs in another form's prompt.
 *
 * This is the test that was missing when the HCG register — its Swedish
 * attribution openers, a claim that "the system quotes every answer in the
 * report's observations" that is true only of the HCG pipeline, and a skip-value
 * set that read Förtroendemodellen's substantive `not-applicable` answers as
 * "don't know" — sat in the shared submission formatter and so reached that
 * form's dozen-odd generation calls.
 *
 * It goes through `FormService.buildAnalysisSubmission`, the same call the
 * server action makes, rather than re-deriving the arguments: the original
 * defect was in how the service applied the shared text, so a test that only
 * exercises `formatSubmission` cannot see the class of bug it exists for.
 */
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { FormService } from "@/lib/effect/services/FormService";
import { FORM_IDS } from "./form-ids";
import { hcgSubmissionPolicy } from "./hcg-self-assessment/analysis-submission-policy";
import { getFormById } from "./index";

/** Phrases that belong to one form's policy, never to the shared format. */
const HCG_ONLY = [
  "Ni har svarat att",
  "Era svar tyder på att",
  "report's observations",
  "never state one flatly as a fact",
  "do not walk through them one by one",
];

const submissionFor = (formId: string, locale: string) => {
  const form = getFormById(formId, locale);
  if (!form) throw new Error(`no such form: ${formId}`);
  return Effect.runPromise(
    Effect.gen(function* () {
      const svc = yield* FormService;
      return yield* svc.buildAnalysisSubmission(form, {}, locale);
    }).pipe(Effect.provide(FormService.layer)),
  ).then((submission) => ({ form, submission }));
};

describe("submission policies stay with their form", () => {
  it("only hcg-self-assessment declares a policy; the other form declares none", async () => {
    const declared = FORM_IDS.filter(
      (id) => getFormById(id)?.analysisConfiguration?.submissionPolicy,
    );
    expect(declared).toEqual(["hcg-self-assessment"]);
    expect(
      getFormById("hcg-self-assessment")?.analysisConfiguration
        ?.submissionPolicy,
    ).toBe(hcgSubmissionPolicy);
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
      for (const answer of submission.sections.flatMap((s) => s.answers)) {
        expect(
          answer.evidence,
          `${formId}/${answer.id} was given an evidence sentence it never asked for`,
        ).toBeNull();
      }
    }
  });

  it("ai-risk-assessment carries none of the HCG register, in every locale it ships", async () => {
    const form = getFormById("ai-risk-assessment");
    if (!form) throw new Error("form not found");
    const locales = Object.keys(form.messages);
    expect(locales.length).toBeGreaterThan(2);
    for (const locale of locales) {
      const { submission } = await submissionFor("ai-risk-assessment", locale);
      for (const phrase of HCG_ONLY) {
        expect(
          submission.prompt,
          `ai-risk-assessment/${locale} carries "${phrase}"`,
        ).not.toContain(phrase);
      }
      for (const answer of submission.sections.flatMap((s) => s.answers)) {
        expect(answer.evidence, `${locale}/${answer.id}`).toBeNull();
      }
    }
  });

  it("reads ai-risk's own 'not-applicable' as an answer, never as a shrug", async () => {
    const form = getFormById("ai-risk-assessment", "en");
    if (!form) throw new Error("form not found");
    const submission = await Effect.runPromise(
      Effect.gen(function* () {
        const svc = yield* FormService;
        return yield* svc.buildAnalysisSubmission(
          form,
          { "system-explainability": "not-applicable" },
          "en",
        );
      }).pipe(Effect.provide(FormService.layer)),
    );
    const answer = submission.sections
      .flatMap((s) => s.answers)
      .find((a) => a.id === "system-explainability");
    expect(answer?.state).not.toBe("skipped");
    expect(submission.prompt).not.toContain(
      "Does not generate decisions [skipped]",
    );
  });

  it("hcg-self-assessment still gets its own register and its own skip values", async () => {
    const { submission } = await submissionFor("hcg-self-assessment", "sv");
    expect(submission.prompt).toContain("with the register's openers");
    expect(submission.prompt).toContain("report's observations");

    const form = getFormById("hcg-self-assessment", "sv");
    if (!form) throw new Error("form not found");
    const answered = await Effect.runPromise(
      Effect.gen(function* () {
        const svc = yield* FormService;
        return yield* svc.buildAnalysisSubmission(
          form,
          { "q19-future-scenarios": "dont-know" },
          "sv",
        );
      }).pipe(Effect.provide(FormService.layer)),
    );
    expect(
      answered.sections
        .flatMap((s) => s.answers)
        .find((a) => a.id === "q19-future-scenarios")?.state,
    ).toBe("skipped");
  });
});
