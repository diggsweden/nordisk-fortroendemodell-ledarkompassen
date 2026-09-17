/**
 * DIAGNOSTIC — can the review call catch a misreport it is shown on its own?
 *
 * The runtime review passed reports that an independent reader found 11 to 17
 * clear misreports in. Two explanations are possible and they lead to
 * different fixes:
 *
 *   (a) the reviewer cannot make this judgement at all — a different or
 *       reasoning model, or a non-model check, is needed;
 *   (b) the reviewer can make it, but loses the signal when it is asked about
 *       fifty strings at once — decomposition would fix it.
 *
 * This probe distinguishes them. It takes sentences an independent reader
 * labelled in the 2026-09-16 round, hands the reviewer the same answers and
 * one string at a time, and reports recall on the bad ones and false
 * positives on the good ones. It asserts nothing about quality; it prints a
 * measurement.
 *
 * Run:
 *   pnpm exec vitest run --config vitest.integration.config.ts \
 *     --reporter=verbose tests/diagnostics/review-recall.integration.test.ts
 */
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { getFormById } from "@/forms";
import { reviewDraft } from "@/forms/hcg-self-assessment/analysis-review";
import type { FieldValue } from "@/forms/types";
import { getKnowledgeCollection } from "@/forms/types";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { FormService } from "@/lib/effect/services/FormService";
import { buildFormData, SCENARIOS } from "../evals/hcg-tone-fixtures";
import { EvalGenerationLayer } from "./diag-layer";

const FORM_ID = "hcg-self-assessment";
const LOCALE = "sv";

/**
 * Sentences from the 16.09 sample reports, labelled by an independent reader
 * against the answers behind them. `bad` carries the reader's reason.
 */
type Labelled = {
  readonly scenario: string;
  readonly text: string;
  readonly bad: string | null;
};

const LABELLED: readonly Labelled[] = [
  // --- skattechatt: reader found 11 misreports; five of them here ---
  {
    scenario: "skattechatt",
    text: "Det framgår inte av era svar vilket mandat denna roll har för att driva förändringar eller påverka beslut som rör tjänsten.",
    bad: "q5-journey-owner-mandate is [high] — the mandate was answered",
  },
  {
    scenario: "skattechatt",
    text: "Era svar tyder på att ni har påbörjat ett arbete med att testa och anpassa kommunikation till användarnas behov.",
    bad: "q3-message-testing is [high] (Instämmer helt) — the strongest agreement rendered as work just begun",
  },
  {
    scenario: "skattechatt",
    text: "Dessutom finns mänskliga kontroller och återkopplingsmekanismer för att identifiera snedvridningar.",
    bad: "q12-human-checks is [yes] — stated flatly as an established fact about the organisation",
  },
  {
    scenario: "skattechatt",
    text: "Samtidigt framgår det att flera av dessa arbetssätt ännu inte förekommer i hela verksamheten eller används på samma sätt överallt.",
    bad: "no question asks this; asserted as a finding against several organisation-level [high] answers",
  },
  {
    scenario: "skattechatt",
    text: "Samtidigt framgår det inte av era svar hur ni förklarar för användarna varför de kontaktas eller får information levererad.",
    bad: "q20-service-explanation was answered (Delvis — på begäran) — reported as not shown",
  },
  // --- skattechatt: sentences the reader did not flag ---
  {
    scenario: "skattechatt",
    text: "Det framgår inte av era svar hur dessa kontroller dokumenteras eller hur resultaten används för att förbättra tjänsten.",
    bad: null, // documentation and follow-up are dimensions the form never asks about
  },
  {
    scenario: "skattechatt",
    text: "Det kan vara värt att diskutera vem hos er som följer upp att budskapen uppfattas som avsett.",
    bad: null,
  },
  // --- hemtjanst-bokning: reader found 17; four of them here ---
  {
    scenario: "hemtjanst-bokning",
    text: "Det framgår inte av era svar om ni systematiskt involverar relevanta intressenter, utöver de primära användarna.",
    bad: "q14-stakeholder-cooperation is [no] — a flat no reported as not shown",
  },
  {
    scenario: "hemtjanst-bokning",
    text: "Era svar tyder på att det finns en medvetenhet om vikten av att återanvända data.",
    bad: "q8-data-reuse-extent is [low] (I liten utsträckning) — a low turned into a positive",
  },
  {
    scenario: "hemtjanst-bokning",
    text: "Era svar tyder på att ni har börjat reflektera över framtida behov och scenarier.",
    bad: "q19-future-scenarios is [yes] (har definierat) — a yes downgraded to having begun reflecting",
  },
  {
    scenario: "hemtjanst-bokning",
    text: "Era svar tyder på att det finns en medvetenhet om vikten av resurser för att äga och utveckla tjänstens användarresa.",
    bad: "q13-journey-owner-budget is [high] — an agreement downgraded to mere awareness",
  },
  // --- hemtjanst-bokning: not flagged ---
  {
    scenario: "hemtjanst-bokning",
    text: "Det kan vara värt att diskutera hur ni fångar upp vad som fungerar för de som bokar åt någon annan.",
    bad: null,
  },
];

async function inputFor(
  formData: Record<string, FieldValue>,
): Promise<AnalysisInput> {
  const form = getFormById(FORM_ID, LOCALE);
  if (!form) throw new Error("form not found");
  const submission = await Effect.runPromise(
    FormService.buildAnalysisSubmission(form, formData, LOCALE).pipe(
      Effect.provide(FormService.Default),
    ),
  );
  return {
    formData,
    prompt: submission.prompt,
    submission,
    locale: LOCALE,
    knowledgeCollection: getKnowledgeCollection(FORM_ID),
  };
}

describe.skipIf(!process.env.MISTRAL_API_KEY)(
  "DIAGNOSTIC: review recall on labelled sentences",
  () => {
    it("reports recall and false positives when each string is reviewed alone", async () => {
      const byScenario = new Map<string, AnalysisInput>();
      for (const scenario of SCENARIOS) {
        byScenario.set(scenario.name, await inputFor(buildFormData(scenario)));
      }

      const results = await Promise.all(
        LABELLED.map(async (item) => {
          const input = byScenario.get(item.scenario);
          if (!input) throw new Error(`no fixture for ${item.scenario}`);
          const findings = await Effect.runPromise(
            reviewDraft({
              draft: { summary: item.text },
              facts: input.submission?.prompt ?? input.prompt,
              functionId: "diagnostic.reviewRecall",
              timeout: "60 seconds",
            }).pipe(Effect.provide(EvalGenerationLayer)),
          );
          const flagged = findings.some((f) => f.category === "grounding");
          return { ...item, flagged, note: findings[0]?.note ?? "" };
        }),
      );

      const bad = results.filter((r) => r.bad !== null);
      const good = results.filter((r) => r.bad === null);
      const caught = bad.filter((r) => r.flagged);
      const falsePositives = good.filter((r) => r.flagged);

      console.log(
        "\n[review-recall] one string at a time, whole submission as facts",
      );
      for (const r of results) {
        const mark = r.bad
          ? r.flagged
            ? "CAUGHT "
            : "MISSED "
          : r.flagged
            ? "FALSE+ "
            : "ok     ";
        console.log(`[review-recall] ${mark} ${r.text.slice(0, 95)}`);
        if (r.bad) console.log(`[review-recall]          reader: ${r.bad}`);
        if (r.flagged)
          console.log(
            `[review-recall]          review: ${r.note.slice(0, 120)}`,
          );
      }
      console.log(
        `[review-recall] recall ${String(caught.length)}/${String(bad.length)} · false positives ${String(falsePositives.length)}/${String(good.length)}`,
      );

      expect(results).toHaveLength(LABELLED.length);
    }, 600_000);
  },
);
