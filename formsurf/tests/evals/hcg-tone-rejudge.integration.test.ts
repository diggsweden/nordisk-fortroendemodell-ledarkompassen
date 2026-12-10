/**
 * EVAL — grade saved tone-eval reports on the evals' grader (Large 4).
 *
 * The tone eval's own grounding count is the pipeline's reviewer on the
 * writer's model: fast, and right about three times in four on the sentence
 * kinds it was not developed on (review-verdicts, 10.12). This is the score:
 * the same brief on EVAL_JUDGE_MODEL (diag-layer.ts), which was right in 41
 * of 42 verdicts on those kinds. No report is generated again.
 *
 * A report is graded in parts — each principle, the summary, each group of
 * collected points — because the grader's time grows with the strings in a
 * call: a whole report in one call did not answer in 20 minutes, and seven
 * strings take three to ten minutes when three calls run at once. One model
 * call per part with text in it, about twelve per report; the planned count
 * is printed first. Nothing is asserted.
 *
 * Run:
 *   REJUDGE_DIR=<dir with tone-*.json, searched one level deep> \
 *   pnpm exec vitest run --config vitest.integration.config.ts \
 *     tests/evals/hcg-tone-rejudge.integration.test.ts
 *
 * REJUDGE_LIMIT=1 takes the first ungraded report only, to time the grader.
 * REJUDGE_CONCURRENCY=3 grades three parts at a time (default 1).
 * Verdicts go beside each report as `<name>.<model>.rejudge.json`, part by
 * part: a run that stops, or a part the grader did not answer, is picked up
 * by the next run without grading the finished parts again.
 */
import fs from "node:fs";
import path from "node:path";

import { Effect } from "effect";
import { describe, it } from "vitest";

import { getFormById } from "@/forms";
import {
  modelStrings,
  type ReviewedVerdict,
  reviewVerdicts,
} from "@/forms/hcg-self-assessment/analysis-review";
import { FormService } from "@/lib/effect/services/FormService";
import {
  EVAL_JUDGE_LABEL,
  EVAL_JUDGE_MODEL,
  EVAL_JUDGE_TIMEOUT,
  EvalJudgeLayer,
} from "../diagnostics/diag-layer";
import { toneFixtures } from "./hcg-tone-fixtures";

const FORM_ID = "hcg-self-assessment";
const DIR = process.env.REJUDGE_DIR;
const LIMIT = Number(process.env.REJUDGE_LIMIT ?? "0");
const CONCURRENCY = Number(process.env.REJUDGE_CONCURRENCY ?? "1");
const SUFFIX = `.${EVAL_JUDGE_MODEL}.rejudge.json`;

type Saved = {
  readonly fixture: string;
  readonly locale: string;
  readonly plainLanguage?: string;
  readonly report: Record<string, unknown>;
};

/** One graded part: every verdict, passes included, at report-level paths. */
type GradedPart = {
  readonly strings: number;
  readonly seconds: number;
  readonly verdicts: readonly ReviewedVerdict[];
};

type Graded = {
  readonly source: string;
  readonly fixture: string;
  readonly locale: string;
  readonly plainLanguage?: string;
  readonly judge: string;
  /** Keyed by the part's path in the report. */
  readonly parts: Record<string, GradedPart>;
};

type Part = { readonly path: string; readonly draft: unknown };

/** Every tone report in the directory and its immediate subdirectories. */
function savedReports(dir: string): string[] {
  const isReport = (name: string) =>
    name.startsWith("tone-") &&
    name.endsWith(".json") &&
    !name.endsWith(".rejudge.json");
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? fs
            .readdirSync(path.join(dir, entry.name))
            .filter(isReport)
            .map((name) => path.join(dir, entry.name, name))
        : isReport(entry.name)
          ? [path.join(dir, entry.name)]
          : [],
    )
    .sort();
}

/**
 * The report cut small: one part per element of a top-level list (a
 * principle, a group of collected points), and every other top-level field
 * as its own part. Parts without model-written text (a principle that was
 * not assessed, the metadata) cost no call.
 */
function partsOf(report: Record<string, unknown>): Part[] {
  return Object.entries(report)
    .flatMap(([key, value]): Part[] =>
      Array.isArray(value)
        ? value.map((element, index) => ({
            path: `${key}[${String(index)}]`,
            draft: element,
          }))
        : [{ path: key, draft: value }],
    )
    .filter((part) => modelStrings(part.draft).length > 0);
}

/** A path inside a part, as a path inside the report. */
const inReport = (part: string, inner: string) =>
  inner === ""
    ? part
    : inner.startsWith("[")
      ? part + inner
      : `${part}.${inner}`;

const readGraded = (file: string): Graded | undefined =>
  fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, "utf-8")) as Graded)
    : undefined;

async function factsFor(fixture: string, locale: string): Promise<string> {
  const form = getFormById(FORM_ID, locale);
  if (!form) throw new Error("form not found");
  const formData = toneFixtures(locale)[fixture];
  if (!formData) throw new Error(`no tone fixture named ${fixture}`);
  const submission = await Effect.runPromise(
    FormService.use((service) =>
      service.buildAnalysisSubmission(form, formData, locale),
    ).pipe(Effect.provide(FormService.layer)),
  );
  return submission.prompt;
}

describe.skipIf(!DIR || !process.env.MISTRAL_API_KEY)(
  "EVAL: grade saved tone reports on the evals' grader",
  () => {
    it(
      "grades each saved report part by part",
      async () => {
        if (!DIR) return;
        const work = savedReports(DIR)
          .map((file) => {
            const saved = JSON.parse(fs.readFileSync(file, "utf-8")) as Saved;
            const out = file.replace(/\.json$/, SUFFIX);
            const done = readGraded(out)?.parts ?? {};
            const todo = partsOf(saved.report).filter(
              (part) => !(part.path in done),
            );
            return { file, out, saved, todo };
          })
          .filter((report) => report.todo.length > 0)
          .slice(0, LIMIT > 0 ? LIMIT : undefined);
        const calls = work.reduce((n, report) => n + report.todo.length, 0);
        console.log(
          `[rejudge] ${String(work.length)} report(s), ${String(calls)} part(s) → ${String(calls)} model calls, ${String(CONCURRENCY)} at a time — judge ${EVAL_JUDGE_LABEL}`,
        );

        for (const { file, out, saved, todo } of work) {
          const facts = await factsFor(saved.fixture, saved.locale);
          const name = path.relative(DIR, file);
          await Effect.runPromise(
            Effect.forEach(
              todo,
              (part) =>
                Effect.gen(function* () {
                  const strings = modelStrings(part.draft).length;
                  const t0 = performance.now();
                  // Every verdict, passes included: the reviewer fails open
                  // with an empty answer, which is not a part with no faults.
                  const verdicts = yield* reviewVerdicts({
                    draft: part.draft,
                    facts,
                    functionId: "eval.rejudge",
                    locale: saved.locale,
                    timeout: EVAL_JUDGE_TIMEOUT,
                  });
                  const seconds = (performance.now() - t0) / 1000;
                  if (verdicts.length === 0) {
                    console.log(
                      `[rejudge] ${name} | ${part.path} | ${String(strings)} strings | ${seconds.toFixed(0)}s | NO ANSWER — left for the next run`,
                    );
                    return;
                  }
                  // Written after each part, so a stopped run keeps its work.
                  const graded: Graded = {
                    source: path.basename(file),
                    fixture: saved.fixture,
                    locale: saved.locale,
                    plainLanguage: saved.plainLanguage,
                    judge: EVAL_JUDGE_MODEL,
                    parts: {
                      ...readGraded(out)?.parts,
                      [part.path]: {
                        strings,
                        seconds,
                        verdicts: verdicts.map((v) => ({
                          ...v,
                          path: inReport(part.path, v.path),
                        })),
                      },
                    },
                  };
                  fs.writeFileSync(out, `${JSON.stringify(graded, null, 2)}\n`);
                  const failed = verdicts.filter((v) => v.verdict !== "pass");
                  const grounding = failed.filter(
                    (v) => v.verdict === "grounding",
                  ).length;
                  console.log(
                    `[rejudge] ${name} | ${part.path} | ${String(verdicts.length)}/${String(strings)} judged | ${seconds.toFixed(0)}s | grounding ${String(grounding)} | register ${String(failed.length - grounding)}`,
                  );
                }),
              { concurrency: CONCURRENCY, discard: true },
            ).pipe(Effect.provide(EvalJudgeLayer)),
          );
        }
      },
      24 * 60 * 60 * 1000,
    );
  },
);
