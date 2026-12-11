/**
 * A/B — what do the review, the repair and the code corrections buy?
 *
 * Arm A is the pipeline as it ships. Arm B runs the same prompts with
 * `HCG_ANALYSIS_GUARDS=off`: no review, no repair, no regeneration, no drop,
 * no recomputed total — the writer's own draft, assembled. Both arms are
 * scored the same way, by the sentence grader (hcg-sentence-grader.ts) on a
 * model other than the writer's, and by the two defects code can count.
 * Nothing is gated; both arms are written out for a reader.
 *
 * What this does NOT test: the code-written observations (a schema decision;
 * the model is never asked for them in either arm) and the retrieval phase
 * (identical for both).
 *
 * Five submissions per arm, each arm generated as one wave of five. Grading
 * adds about four grader calls per report, forty in all, two reports at a
 * time; EVAL_GRADE=off leaves the counts from code only. Two grader runs
 * agree on about 85 % of the sentences they flag, so a difference of a few
 * sentences between the arms is noise.
 *
 * Run:
 *   docker compose up -d chroma valkey
 *   pnpm exec vitest run --config vitest.integration.config.ts tests/evals/hcg-guards-ab.integration.test.ts
 */
import fs from "node:fs";
import path from "node:path";

import { Duration, Effect, Option } from "effect";
import { beforeAll, describe, expect, it } from "vitest";

import type { HCGAnalysisReport } from "@/forms/hcg-self-assessment/report-schema";
import {
  EVAL_GENERATOR_LABEL,
  EVAL_JUDGE_LABEL,
  EvalJudgeLayer,
} from "../diagnostics/diag-layer";
import {
  emptyBodies,
  type FormData,
  generateReport,
  type HcgInput,
  hcgInput,
  ingestHcgKnowledge,
  repeatedSentences,
  wordCount,
} from "./hcg-eval-kit";
import {
  type Grade,
  type GradeCounts,
  gradeReport,
} from "./hcg-sentence-grader";
import { buildFormData, SCENARIOS, TONE_FIXTURES } from "./hcg-tone-fixtures";

const LOCALE = "sv";
const GRADE = process.env.EVAL_GRADE !== "off";
const GRADE_TIMEOUT = Duration.minutes(15);
const OUTPUT_DIR = path.join(import.meta.dirname, ".output", "ab");

const ARMS = ["A-guards-on", "B-prompt-only"] as const;
type Arm = (typeof ARMS)[number];

const SUBMISSIONS: ReadonlyArray<{
  readonly name: string;
  readonly formData: FormData;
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

type Run = {
  readonly arm: Arm;
  readonly name: string;
  readonly latencyMs: number;
  readonly report: HCGAnalysisReport;
  readonly input: HcgInput;
  readonly emptyBodies: number;
  readonly repeatedSentences: number;
  readonly words: number;
};

/** A run on disk; written once generated, and again with its grade. */
function writeRun(run: Run, grade: Grade | null | "pending") {
  fs.writeFileSync(
    path.join(OUTPUT_DIR, `${run.arm}-${run.name}.json`),
    `${JSON.stringify(
      {
        arm: run.arm,
        name: run.name,
        generator: EVAL_GENERATOR_LABEL,
        grader: GRADE ? EVAL_JUDGE_LABEL : "off",
        generatedAt: new Date().toISOString(),
        latencyMs: run.latencyMs,
        measures: {
          grade,
          emptyBodies: run.emptyBodies,
          repeatedSentences: run.repeatedSentences,
          words: run.words,
        },
        formData: run.input.formData,
        report: run.report,
      },
      null,
      2,
    )}\n`,
  );
}

/** One arm: the five reports, generated at once. */
async function generateArm(arm: Arm): Promise<Run[]> {
  const previous = process.env.HCG_ANALYSIS_GUARDS;
  process.env.HCG_ANALYSIS_GUARDS = arm === "A-guards-on" ? "on" : "off";
  try {
    return await Promise.all(
      SUBMISSIONS.map(async ({ name, formData }) => {
        const input = await hcgInput(formData, LOCALE);
        const { report, latencyMs } = await generateReport(input);
        const run: Run = {
          arm,
          name,
          latencyMs,
          report,
          input,
          emptyBodies: emptyBodies(report).length,
          repeatedSentences: repeatedSentences(report).length,
          words: wordCount(report),
        };
        writeRun(run, GRADE ? "pending" : null);
        return run;
      }),
    );
  } finally {
    if (previous === undefined) delete process.env.HCG_ANALYSIS_GUARDS;
    else process.env.HCG_ANALYSIS_GUARDS = previous;
  }
}

/** The grade per run; null where the grader did not answer every call. */
const gradeRuns = (runs: readonly Run[]) =>
  Effect.runPromise(
    Effect.forEach(
      runs,
      (run) =>
        gradeReport({
          report: run.report,
          locale: LOCALE,
          submission: run.input.submission,
          timeout: GRADE_TIMEOUT,
        }).pipe(Effect.map(Option.getOrNull)),
      { concurrency: 2 },
    ).pipe(Effect.provide(EvalJudgeLayer)),
  );

const count = (value: number | undefined) =>
  value === undefined ? "—" : String(value);

describe.skipIf(!process.env.MISTRAL_API_KEY)(
  "A/B: what the guards buy",
  () => {
    beforeAll(async () => {
      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
      await ingestHcgKnowledge();
    }, 1_800_000);

    it("runs both arms on the same five submissions and reports the difference", async () => {
      const runs = [
        ...(await generateArm("A-guards-on")),
        ...(await generateArm("B-prompt-only")),
      ];
      const grades: (Grade | null)[] = GRADE
        ? await gradeRuns(runs)
        : runs.map(() => null);

      runs.forEach((run, index) => {
        writeRun(run, grades[index]);
      });

      const lines: string[] = [
        `[ab] writer ${EVAL_GENERATOR_LABEL} — grader ${GRADE ? EVAL_JUDGE_LABEL : "off"}`,
        "[ab] arm            | submission        | latency | misreport | gap not asked | advice | sentences | empty | repeats | words",
      ];
      for (const arm of ARMS) {
        const rows = runs
          .map((run, index) => ({ run, grade: grades[index]?.counts }))
          .filter(({ run }) => run.arm === arm);
        for (const { run, grade } of rows) {
          lines.push(
            `[ab] ${arm.padEnd(14)} | ${run.name.padEnd(17)} | ${`${(run.latencyMs / 1000).toFixed(1)}s`.padStart(7)} | ${count(grade?.misreport).padStart(9)} | ${count(grade?.gap).padStart(13)} | ${count(grade?.advice).padStart(6)} | ${count(grade?.sentences).padStart(9)} | ${String(run.emptyBodies).padStart(5)} | ${String(run.repeatedSentences).padStart(7)} | ${String(run.words).padStart(5)}`,
          );
        }
        const graded = rows.flatMap(({ grade }) => (grade ? [grade] : []));
        const sum = (pick: (counts: GradeCounts) => number) =>
          graded.reduce((total, counts) => total + pick(counts), 0);
        lines.push(
          `[ab] ${arm} TOTAL over ${String(graded.length)} graded report(s): misreport ${String(sum((c) => c.misreport))} · gap not asked ${String(sum((c) => c.gap))} · advice ${String(sum((c) => c.advice))} · of ${String(sum((c) => c.sentences))} sentences — empty ${String(rows.reduce((total, { run }) => total + run.emptyBodies, 0))} · repeats ${String(rows.reduce((total, { run }) => total + run.repeatedSentences, 0))}`,
        );
      }
      fs.writeFileSync(
        path.join(OUTPUT_DIR, "summary.txt"),
        `${lines.join("\n")}\n`,
      );
      for (const line of lines) console.log(line);

      expect(runs).toHaveLength(SUBMISSIONS.length * 2);
      if (GRADE)
        expect
          .soft(
            grades.filter((grade) => grade === null),
            "the grader did not answer every call in time",
          )
          .toEqual([]);
    }, 7_200_000);
  },
);
