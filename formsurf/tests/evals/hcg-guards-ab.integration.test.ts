/**
 * A/B — what do the checks, the repair and the code corrections actually buy?
 *
 * Arm A is the pipeline as it ships. Arm B runs the same prompts with
 * `HCG_ANALYSIS_GUARDS=off`: no review, no repair, no regeneration, no drop,
 * no recomputed total — the model's own draft, assembled. Both arms are then
 * measured with the same checks (the word-list lint and a post-hoc review of
 * the whole report), as measurements rather than gates, and both are written
 * out for a reader.
 *
 * What this does NOT test: the code-written observations (they are a schema
 * decision — the model is never asked for them in either arm) and the
 * retrieval phase (identical for both).
 *
 * Five submissions per arm, each arm run as one wave of five so the provider
 * sees at most ~50 calls at a time.
 *
 * Run:
 *   docker compose up -d chroma valkey
 *   pnpm exec vitest run --config vitest.integration.config.ts tests/evals/hcg-guards-ab.integration.test.ts
 */
import fs from "node:fs";
import path from "node:path";

import { Effect, Layer } from "effect";
import { beforeAll, describe, expect, it } from "vitest";

import { getFormById } from "@/forms";
import { lintReport } from "@/forms/hcg-self-assessment/analysis-register";
import { reviewReport } from "@/forms/hcg-self-assessment/analysis-review";
import { analyze } from "@/forms/hcg-self-assessment/analyze";
import type { HCGAnalysisReport } from "@/forms/hcg-self-assessment/report-schema";
import type { FieldValue } from "@/forms/types";
import { getKnowledgeCollection } from "@/forms/types";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { FormService } from "@/lib/effect/services/FormService";
import {
  DiagRetrievalLayer,
  EVAL_GENERATOR_LABEL,
  EvalGenerationLayer,
} from "../diagnostics/diag-layer";
import { buildFormData, SCENARIOS, TONE_FIXTURES } from "./hcg-tone-fixtures";

const FORM_ID = "hcg-self-assessment";
const LOCALE = "sv";
const COLLECTION = getKnowledgeCollection(FORM_ID);
const OUTPUT_DIR = path.join(import.meta.dirname, ".output", "ab");

const SUBMISSIONS: ReadonlyArray<{
  readonly name: string;
  readonly formData: Record<string, FieldValue>;
}> = [
  ...Object.entries(TONE_FIXTURES).map(([name, formData]) => ({
    name,
    formData,
  })),
  ...SCENARIOS.map((scenario) => ({
    name: scenario.name,
    formData: buildFormData(scenario),
  })),
];

async function buildInput(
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
    knowledgeCollection: COLLECTION,
  };
}

// =============================================================================
// Measurements — the same numbers for both arms, none of them gates
// =============================================================================

const normalise = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\s.,;:!?”“"]+/g, " ")
    .trim();

type Measures = {
  readonly lint: number;
  readonly grounding: number;
  readonly lintTerms: readonly string[];
  readonly groundingTerms: readonly string[];
  readonly emptyBodies: number;
  readonly repeatedSentences: number;
  readonly words: number;
};

/** Every model-written string of the report, with its path. */
function prose(report: HCGAnalysisReport): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  const walk = (value: unknown, at: string, key?: string) => {
    if (typeof value === "string") {
      if (key !== "keyObservations" && key !== "areaName")
        out.push({ path: at, text: value });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        walk(item, `${at}[${String(index)}]`, key);
      });
      return;
    }
    if (value && typeof value === "object") {
      for (const [nested, item] of Object.entries(value)) {
        walk(item, at ? `${at}.${nested}` : nested, nested);
      }
    }
  };
  walk(report, "");
  return out;
}

async function measure(
  report: HCGAnalysisReport,
  input: AnalysisInput,
): Promise<Measures> {
  const lint = lintReport(report, LOCALE);
  const grounding = await Effect.runPromise(
    reviewReport(report, input).pipe(Effect.provide(EvalGenerationLayer)),
  );
  const texts = prose(report);

  const emptyBodies = texts.filter(
    ({ path: at, text }) =>
      /\.description$/.test(at) && text.trim().length < 25,
  ).length;

  const seen = new Set<string>();
  let repeatedSentences = 0;
  // A collected point is a digest and may repeat a question as its title.
  const digestTitle =
    /^implementationRecommendations\[\d+\]\.actions\[\d+\]\.title$/;
  for (const { path: at, text } of texts) {
    if (digestTitle.test(at)) continue;
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      const key = normalise(sentence);
      if (key.length < 60) continue;
      if (seen.has(key)) repeatedSentences++;
      else seen.add(key);
    }
  }

  return {
    lint: lint.length,
    grounding: grounding.length,
    lintTerms: [...new Set(lint.map((f) => `${f.category}:${f.term}`))],
    groundingTerms: [...new Set(grounding.map((f) => f.term))],
    emptyBodies,
    repeatedSentences,
    words: texts
      .map(({ text }) => text)
      .join(" ")
      .split(/\s+/).length,
  };
}

// =============================================================================
// Run
// =============================================================================

type Run = {
  readonly arm: "A-guards-on" | "B-prompt-only";
  readonly name: string;
  readonly latencyMs: number;
  readonly measures: Measures;
};

const runs: Run[] = [];

async function runArm(arm: Run["arm"]): Promise<void> {
  const previous = process.env.HCG_ANALYSIS_GUARDS;
  process.env.HCG_ANALYSIS_GUARDS = arm === "A-guards-on" ? "on" : "off";
  try {
    await Promise.all(
      SUBMISSIONS.map(async ({ name, formData }) => {
        const input = await buildInput(formData);
        const started = performance.now();
        const result = await Effect.runPromise(
          analyze(input).pipe(
            Effect.provide(
              Layer.mergeAll(DiagRetrievalLayer, EvalGenerationLayer),
            ),
          ),
        );
        const latencyMs = performance.now() - started;
        const measures = await measure(result.report, input);
        runs.push({ arm, name, latencyMs, measures });
        fs.writeFileSync(
          path.join(OUTPUT_DIR, `${arm}-${name}.json`),
          `${JSON.stringify(
            {
              arm,
              name,
              generator: EVAL_GENERATOR_LABEL,
              generatedAt: new Date().toISOString(),
              latencyMs,
              measures,
              formData,
              report: result.report,
            },
            null,
            2,
          )}\n`,
        );
      }),
    );
  } finally {
    if (previous === undefined) delete process.env.HCG_ANALYSIS_GUARDS;
    else process.env.HCG_ANALYSIS_GUARDS = previous;
  }
}

describe.skipIf(!process.env.MISTRAL_API_KEY)(
  "A/B: what the guards buy",
  () => {
    beforeAll(async () => {
      expect(
        process.env.CHROMA_COLLECTION_PREFIX,
        "the A/B must run namespaced — set CHROMA_COLLECTION_PREFIX=diag- in formsurf/.env.test",
      ).toBe("diag-");
      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
      await Effect.runPromise(
        Effect.gen(function* () {
          const fk = yield* FormKnowledgeService;
          if (!(yield* fk.checkHealth())) {
            return yield* Effect.dieMessage(
              "ChromaDB unreachable — run: docker compose up -d chroma",
            );
          }
          yield* fk.ingestFormKnowledge(FORM_ID);
        }).pipe(Effect.provide(DiagRetrievalLayer)),
      );
    }, 1_800_000);

    it("runs both arms on the same five submissions and reports the difference", async () => {
      await runArm("A-guards-on");
      await runArm("B-prompt-only");

      const lines: string[] = [
        `[ab] writer ${EVAL_GENERATOR_LABEL}`,
        "[ab] arm            | submission        | latency | lint | grounding | empty | repeats | words",
      ];
      for (const arm of ["A-guards-on", "B-prompt-only"] as const) {
        for (const run of runs.filter((r) => r.arm === arm)) {
          const m = run.measures;
          lines.push(
            `[ab] ${arm.padEnd(14)} | ${run.name.padEnd(17)} | ${`${(run.latencyMs / 1000).toFixed(1)}s`.padStart(7)} | ${String(m.lint).padStart(4)} | ${String(m.grounding).padStart(9)} | ${String(m.emptyBodies).padStart(5)} | ${String(m.repeatedSentences).padStart(7)} | ${String(m.words).padStart(5)}`,
          );
        }
        const arms = runs.filter((r) => r.arm === arm);
        const total = (pick: (m: Measures) => number) =>
          arms.reduce((sum, r) => sum + pick(r.measures), 0);
        lines.push(
          `[ab] ${arm} TOTAL: lint ${String(total((m) => m.lint))} · grounding ${String(total((m) => m.grounding))} · empty ${String(total((m) => m.emptyBodies))} · repeats ${String(total((m) => m.repeatedSentences))}`,
        );
        const terms = new Set(arms.flatMap((r) => r.measures.lintTerms));
        const gterms = new Set(arms.flatMap((r) => r.measures.groundingTerms));
        if (terms.size > 0)
          lines.push(`[ab] ${arm} lint terms: ${[...terms].join(", ")}`);
        if (gterms.size > 0)
          lines.push(
            `[ab] ${arm} grounding findings: ${[...gterms].join(", ")}`,
          );
      }
      fs.writeFileSync(
        path.join(OUTPUT_DIR, "summary.txt"),
        `${lines.join("\n")}\n`,
      );
      for (const line of lines) console.log(line);

      expect(runs).toHaveLength(SUBMISSIONS.length * 2);
    }, 1_800_000);
  },
);
