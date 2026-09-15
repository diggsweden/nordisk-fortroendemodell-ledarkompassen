// @vitest-environment node
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { getFormById } from "@/forms";
import { FormService } from "./FormService";

const run = <A>(effect: Effect.Effect<A, unknown, FormService>) =>
  Effect.runPromise(effect.pipe(Effect.provide(FormService.Default)));

describe("FormService.buildAnalysisSubmission", () => {
  it("groups the HCG answers by principle and shows the chosen option labels", async () => {
    const form = getFormById("hcg-self-assessment", "sv");
    if (!form) throw new Error("form not found");

    const submission = await run(
      Effect.gen(function* () {
        const svc = yield* FormService;
        return yield* svc.buildAnalysisSubmission(
          form,
          {
            "project-description": "En pilot för proaktiva tjänster.",
            "q17-data-driven-decisions": "4",
            "q19-future-scenarios": "dont-know",
          },
          "sv",
        );
      }),
    );

    expect(submission.sections.map((s) => s.sectionKey)).toEqual([
      "sections.context",
      "sections.prompt-1",
      "sections.prompt-2",
      "sections.prompt-3",
      "sections.prompt-4",
      "sections.prompt-5",
      "sections.prompt-6",
      "sections.prompt-7",
      "sections.prompt-8",
    ]);
    expect(submission.prompt).toContain("### Om ditt initiativ");
    expect(submission.prompt).toContain(
      "### 7. Tänk framåt och arbeta proaktivt",
    );
    expect(submission.prompt).toContain(
      "[q17-data-driven-decisions] Vi är datadrivna",
    );
    expect(submission.prompt).toContain(
      "Answer: Instämmer (4 of 5 on the scale)",
    );
    expect(submission.prompt).toContain("Answer: Vet inte");
    expect(submission.prompt).toContain("Answer: (not answered)");
  });
});

describe("FormService.buildAnalysisSubmission — evidence sentences of the real form", () => {
  it("builds a sentence for every option question that passes the register lint, whatever was chosen", async () => {
    const { lintText: lintProse } = await import(
      "@/forms/hcg-self-assessment/analysis-register"
    );
    // The observations are the one place in the report that reports the act
    // of answering, verbatim; the ban on "ni har svarat" is for the model's
    // prose. Everything else in the word lists applies to them too.
    const lintText = (text: string, locale: string) =>
      lintProse(text, locale).filter((f) => f.term !== "ni har svarat");
    const form = getFormById("hcg-self-assessment", "sv");
    if (!form) throw new Error("form not found");

    const build = (data: Record<string, string>) =>
      run(
        Effect.gen(function* () {
          const svc = yield* FormService;
          return yield* svc.buildAnalysisSubmission(form, data, "sv");
        }),
      );

    // Every option question left blank: one "inte besvarat" sentence each.
    const blank = await build({});
    const optionIds = blank.sections
      .flatMap((s) => s.answers)
      .filter((a) => a.evidence !== null)
      .map((a) => a.id);
    expect(optionIds.length).toBeGreaterThanOrEqual(20);

    const offenders: string[] = [];
    for (const answer of blank.sections.flatMap((s) => s.answers)) {
      if (answer.evidence && lintText(answer.evidence, "sv").length > 0) {
        offenders.push(answer.evidence);
      }
    }
    // Every option of every option question chosen in turn.
    const { prepareFieldConfigs } = await import("@/lib/form-utils");
    const fieldConfigs = await prepareFieldConfigs(form.id, "sv");
    for (const id of optionIds) {
      const field = fieldConfigs.find((f) => f.id === id);
      if (!field || !("options" in field)) continue;
      for (const option of field.options) {
        const chosen = await build({ [id]: option.value });
        const answer = chosen.sections
          .flatMap((s) => s.answers)
          .find((a) => a.id === id);
        if (answer?.evidence && lintText(answer.evidence, "sv").length > 0) {
          offenders.push(answer.evidence);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
