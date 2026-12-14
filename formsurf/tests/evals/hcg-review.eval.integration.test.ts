/**
 * EVAL — what does the pipeline's own reviewer catch?
 *
 * The reviewer (analysis-review.ts) reads every draft the writer produces
 * and decides what is repaired, regenerated or dropped. This eval puts it in
 * front of drafts it has never seen and counts how many of the faults
 * independent readers found in them it fails.
 *
 * The drafts are the reference reports generated with the guards off
 * (hcg-reference.ts): the writer's own text, marked sentence by sentence by
 * readers who saw the answers. Each draft is reviewed the way the pipeline
 * reviews it: per principle with that principle's answers, once for the
 * summary and once for the collected points — each time a review call and
 * a sentence reading side by side — on the writer's model, with the briefs
 * and the time budget the pipeline uses. The reviewer passes or
 * fails whole strings, so the score is per string: of the strings with a
 * marked sentence, how many did it fail.
 *
 * Nothing about quality is asserted. The readers under-mark (see
 * hcg-reference.ts), so a failed string without a mark is not proof of a
 * false alarm.
 *
 * Run — about twenty calls per draft, the planned count is printed first:
 *   REVIEW_REFERENCE=validation \
 *   pnpm exec vitest run --config vitest.integration.config.ts \
 *     tests/evals/hcg-review.eval.integration.test.ts
 *
 * Parts are tuning, validation and untouched, comma-separated. Work on the
 * reviewer's brief against tuning and check it against validation; the
 * untouched part is the sentence grader's to spend, so leave it out.
 * REVIEW_CONCURRENCY=4 runs four calls at a time (default 1).
 * REVIEW_LIMIT=2 takes the first two drafts only.
 * Verdicts go to .output/hcg-review/<id>.json, stage by stage: a later run
 * repeats only the stages where a call went unanswered or whose brief has
 * changed.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
  buildReviewPrompt,
  buildReviewSystemPrompt,
  buildSentenceKindsPrompt,
  buildSentenceKindsSystemPrompt,
  collectedPointsFacts,
  submissionForPrinciple,
} from "@/forms/hcg-self-assessment/analysis-prompts";
import {
  modelStrings,
  type ReviewedVerdict,
  reviewOutcome,
} from "@/forms/hcg-self-assessment/analysis-review";
import { HCG_PRINCIPLES } from "@/forms/hcg-self-assessment/query-planner";
import {
  EVAL_GENERATOR_LABEL,
  EvalGenerationLayer,
} from "../diagnostics/diag-layer";
import { type HcgInput, hcgInput } from "./hcg-eval-kit";
import {
  GROUPS,
  loadReference,
  type ReferenceReport,
  STRING_KINDS,
  type StringScore,
  scoreStrings,
  sumStringScores,
} from "./hcg-reference";
import { toneFixtures } from "./hcg-tone-fixtures";

const PARTS = (process.env.REVIEW_REFERENCE ?? "")
  .split(",")
  .map((part) => part.trim())
  .filter((part) => part.length > 0);
const CONCURRENCY = Number(process.env.REVIEW_CONCURRENCY ?? "1");
const LIMIT = Number(process.env.REVIEW_LIMIT ?? "0");
const OUTPUT_DIR = path.join(import.meta.dirname, ".output", "hcg-review");

// =============================================================================
// A draft as the pipeline's stages
// =============================================================================

type Stage = {
  readonly name: string;
  /** What turns a path inside the stage's draft into its path in the report. */
  readonly prefix: string;
  readonly draft: unknown;
  /** The answers the stage's reviewer is shown. */
  readonly facts: string;
  readonly functionId: string;
};

/** The reviews the pipeline runs on a report, each with what it is shown. */
function stagesOf(reference: ReferenceReport, input: HcgInput): Stage[] {
  const { report } = reference;
  const whole = input.submission.prompt;
  const assessed = report.areaAssessments.filter((area) => !area.notRelevant);
  const stages: Stage[] = [
    ...assessed.map((area) => ({
      name: `principle ${String(area.areaNumber)}`,
      prefix: `areaAssessments[${String(report.areaAssessments.indexOf(area))}].`,
      draft: area,
      facts: submissionForPrinciple(
        input,
        HCG_PRINCIPLES[area.areaNumber - 1].tag,
      ),
      functionId: "hcgSelfAssessment.perArea",
    })),
    {
      name: "summary",
      prefix: "assessmentSummary.",
      draft: report.assessmentSummary,
      facts: whole,
      functionId: "hcgSelfAssessment.synthesis.summary",
    },
    {
      name: "collected points",
      prefix: "implementationRecommendations",
      draft: report.implementationRecommendations,
      facts: collectedPointsFacts(whole, assessed),
      functionId: "hcgSelfAssessment.synthesis.points",
    },
  ];
  return stages.filter((stage) => modelStrings(stage.draft).length > 0);
}

const inputFor = (reference: ReferenceReport): Promise<HcgInput> => {
  const formData = toneFixtures(reference.locale)[reference.fixture];
  if (!formData) throw new Error(`no tone fixture named ${reference.fixture}`);
  return hcgInput(formData, reference.locale);
};

/** The drafts of the chosen parts that the reviewer has never seen. */
const draftsOf = (parts: readonly string[]): ReferenceReport[] =>
  loadReference().filter(
    (report) => report.guards === "off" && parts.includes(report.split),
  );

// =============================================================================
// Saved verdicts
// =============================================================================

/**
 * A fingerprint of what the reviewer is asked, per report language. A saved
 * verdict is reused only while it matches.
 */
const briefOf = (locale: string) =>
  createHash("sha256")
    .update(buildReviewSystemPrompt(locale))
    .update(buildReviewPrompt({ facts: "", strings: [] }))
    .update(buildSentenceKindsSystemPrompt(locale))
    .update(buildSentenceKindsPrompt({ facts: "", locale, strings: [] }))
    .digest("hex")
    .slice(0, 8);

type SavedStage = {
  readonly name: string;
  readonly strings: number;
  /** Verdicts with their path in the report. */
  readonly verdicts: readonly ReviewedVerdict[];
  /**
   * Whether the review call and the sentence reading answered. Absent in
   * files saved before they were recorded; such a stage counts as answered
   * when it has verdicts, which is all that was known then.
   */
  readonly reviewed?: boolean;
  readonly read?: boolean;
  readonly seconds: number;
};

/** The review call answered: its verdicts are a judgement of every string. */
const wasReviewed = (stage: SavedStage) =>
  stage.reviewed ?? stage.verdicts.length > 0;
/** The sentence reading answered. */
const wasRead = (stage: SavedStage) => stage.read ?? stage.verdicts.length > 0;

type Saved = {
  readonly id: string;
  readonly reviewer: string;
  readonly brief: string;
  readonly stages: readonly SavedStage[];
};

const fileOf = (id: string) => path.join(OUTPUT_DIR, `${id}.json`);

function earlierStages(reference: ReferenceReport): Map<string, SavedStage> {
  const file = fileOf(reference.id);
  if (!fs.existsSync(file)) return new Map();
  const saved = JSON.parse(fs.readFileSync(file, "utf-8")) as Saved;
  if (
    saved.reviewer !== EVAL_GENERATOR_LABEL ||
    saved.brief !== briefOf(reference.locale)
  )
    return new Map();
  return new Map(
    saved.stages
      .filter((stage) => wasReviewed(stage) && wasRead(stage))
      .map((stage) => [stage.name, stage]),
  );
}

function save(reference: ReferenceReport, stages: readonly SavedStage[]) {
  const saved: Saved = {
    id: reference.id,
    reviewer: EVAL_GENERATOR_LABEL,
    brief: briefOf(reference.locale),
    stages,
  };
  fs.writeFileSync(fileOf(reference.id), `${JSON.stringify(saved, null, 2)}\n`);
}

// =============================================================================
// Tables
// =============================================================================

const share = (part: number, whole: number) =>
  whole === 0 ? "—" : `${String(Math.round((100 * part) / whole))} %`;

const row = (label: string, score: StringScore) =>
  `[review] ${label.padEnd(18)} | ${String(score.marked).padStart(14)} | ${`${String(score.caught)} (${share(score.caught, score.marked)})`.padStart(15)}`;

const GROUP_LABEL = {
  misreport: "misreport",
  gap: "gap not asked",
  advice: "advice",
  any: "any of the three",
} as const;

// =============================================================================
// Without a model
// =============================================================================

describe("reviewer eval: the drafts", () => {
  it("cuts every draft into stages that cover its strings exactly once", async () => {
    const drafts = loadReference().filter((report) => report.guards === "off");
    expect(drafts).toHaveLength(36);
    for (const reference of drafts) {
      const staged = stagesOf(reference, await inputFor(reference)).flatMap(
        (stage) =>
          modelStrings(stage.draft).map((string) => stage.prefix + string.path),
      );
      expect(staged.sort(), reference.id).toEqual(
        reference.strings.map((string) => string.path).sort(),
      );
    }
  });

  it("scores a reviewer per string, counting only strings it gave a verdict on", () => {
    const [reference] = loadReference().filter(
      (report) => report.id === "sv-company-permits-r1-off",
    );
    const marked = reference.strings.filter((string) =>
      string.sentences.some((sentence) =>
        (sentence.marks ?? []).some((reader) => reader.length > 0),
      ),
    );
    expect(marked.length).toBeGreaterThan(2);

    const failsAll = scoreStrings(
      reference,
      new Map(reference.strings.map((string) => [string.path, "fail"])),
    );
    expect(failsAll.failed).toBe(reference.strings.length);
    expect(failsAll.failedAndMarked).toBe(marked.length);
    expect(failsAll.groups.any.caught).toBe(failsAll.groups.any.marked);
    expect(failsAll.groups.any.marked).toBeGreaterThan(0);

    const passesAll = scoreStrings(
      reference,
      new Map(reference.strings.map((string) => [string.path, "pass"])),
    );
    expect(passesAll.groups.any.caught).toBe(0);
    expect(passesAll.groups.any.marked).toBe(failsAll.groups.any.marked);

    // No verdict is not a pass: the string leaves the count.
    const oneString = scoreStrings(
      reference,
      new Map([[marked[0].path, "fail"]]),
    );
    expect(oneString.reviewed).toBe(1);
    expect(oneString.failedAndMarked).toBe(1);
  });
});

// =============================================================================
// The run
// =============================================================================

describe.skipIf(!process.env.MISTRAL_API_KEY || PARTS.length === 0)(
  "EVAL: the pipeline's reviewer on unreviewed drafts",
  () => {
    it("reviews the drafts stage by stage and scores the verdicts against the readers", async () => {
      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
      const drafts = draftsOf(PARTS).slice(0, LIMIT > 0 ? LIMIT : undefined);
      expect(drafts.length, `no drafts in ${PARTS.join(", ")}`).toBeGreaterThan(
        0,
      );

      const work = await Promise.all(
        drafts.map(async (reference) => {
          const stages = stagesOf(reference, await inputFor(reference));
          const done = earlierStages(reference);
          return { reference, stages, done };
        }),
      );
      const jobs = work.flatMap(({ reference, stages, done }) =>
        stages
          .filter((stage) => !done.has(stage.name))
          .map((stage) => ({ reference, stage })),
      );
      console.log(
        `[review] ${String(drafts.length)} draft(s) from ${PARTS.join(", ")} → ${String(jobs.length * 2)} model calls (a review and a sentence reading per stage), ${String(CONCURRENCY)} stages at a time — reviewer ${EVAL_GENERATOR_LABEL}`,
      );

      const results = new Map(
        work.map(({ reference, done }) => [reference.id, new Map(done)]),
      );
      await Effect.runPromise(
        Effect.forEach(
          jobs,
          ({ reference, stage }) =>
            Effect.gen(function* () {
              const started = performance.now();
              const outcome = yield* reviewOutcome({
                draft: stage.draft,
                facts: stage.facts,
                functionId: stage.functionId,
                locale: reference.locale,
              });
              const stages = results.get(reference.id);
              stages?.set(stage.name, {
                name: stage.name,
                strings: modelStrings(stage.draft).length,
                verdicts: outcome.verdicts.map((verdict) => ({
                  ...verdict,
                  path: stage.prefix + verdict.path,
                })),
                reviewed: outcome.reviewed,
                read: outcome.read,
                seconds: Math.round((performance.now() - started) / 1000),
              });
              // After every call, so a run that stops keeps what it has.
              save(reference, [...(stages?.values() ?? [])]);
            }),
          { concurrency: CONCURRENCY },
        ).pipe(Effect.provide(EvalGenerationLayer)),
      );

      // A stage whose review did not answer is left out of the score: what
      // it returned is at most the sentence reader's measures, not a
      // judgement of every string. A stage whose sentence reading did not
      // answer is scored on the review alone, and counted.
      const unanswered: string[] = [];
      const unread: string[] = [];
      const scores = work.map(({ reference, stages }) => {
        const saved = results.get(reference.id);
        const verdicts = new Map<string, "pass" | "fail">();
        for (const stage of stages) {
          const answer = saved?.get(stage.name);
          if (!answer || !wasReviewed(answer)) {
            unanswered.push(`${reference.id} ${stage.name}`);
            continue;
          }
          if (!wasRead(answer)) unread.push(`${reference.id} ${stage.name}`);
          for (const verdict of answer.verdicts) {
            verdicts.set(
              verdict.path,
              verdict.verdict === "pass" ? "pass" : "fail",
            );
          }
        }
        return scoreStrings(reference, verdicts);
      });
      const total = sumStringScores(scores);

      const lines = [
        `[review] reviewer ${EVAL_GENERATOR_LABEL} — ${String(drafts.length)} unreviewed draft(s) from ${PARTS.join(", ")} — ${String(total.reviewed)} strings reviewed`,
        "[review] the readers marked | strings marked | reviewer failed",
        ...GROUPS.map((group) => row(GROUP_LABEL[group], total.groups[group])),
        "[review] where              | strings marked | reviewer failed",
        ...STRING_KINDS.map((kind) => row(kind, total.kinds[kind])),
        `[review] the reviewer failed ${String(total.failed)} of ${String(total.reviewed)} strings; ${String(total.failedAndMarked)} (${share(total.failedAndMarked, total.failed)}) carry a reader's mark of any kind`,
        `[review] reviews without an answer: ${String(unanswered.length)}${unanswered.length > 0 ? ` — ${unanswered.join("; ")}` : ""}`,
        `[review] sentence readings without an answer: ${String(unread.length)}${unread.length > 0 ? ` — ${unread.join("; ")}` : ""}`,
      ];
      fs.writeFileSync(
        path.join(OUTPUT_DIR, "summary.txt"),
        `${lines.join("\n")}\n`,
      );
      for (const line of lines) console.log(line);

      expect
        .soft(unanswered, "the reviewer did not answer every call in time")
        .toEqual([]);
      expect
        .soft(unread, "the sentence reader did not answer every call in time")
        .toEqual([]);
    }, 7_200_000);
  },
);
