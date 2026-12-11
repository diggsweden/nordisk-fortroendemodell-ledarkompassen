/**
 * EVAL — grade saved tone-eval reports sentence by sentence.
 *
 * The score for an HCG report (hcg-sentence-grader.ts): the grader model
 * records what each sentence says without seeing the answers, checks each
 * sentence for overreach with the answers in view, and code compares the
 * record with the answers. No report is generated again, and nothing here
 * uses the pipeline reviewer's brief.
 *
 * A report is graded in runs of GRADE_CHUNK sentences (default 100), two
 * model calls per run: about four calls per report. The planned count is
 * printed first. Nothing is asserted about the reports.
 *
 * Run:
 *   GRADE_DIR=<dir with tone-*.json, searched one level deep> \
 *   pnpm exec vitest run --config vitest.integration.config.ts \
 *     tests/evals/hcg-sentence-grade.eval.integration.test.ts
 *
 * To check the grader itself, grade a part of the reference set
 * (hcg-reference.ts) instead and have it scored against the readers:
 *   GRADE_REFERENCE=validation pnpm exec vitest run … (as above)
 * Parts are tuning, validation and untouched, comma-separated. The
 * untouched part was graded once to confirm the validation result and is
 * spent (hcg-reference.ts). Grades go to .output/hcg-reference. After a
 * change to a brief, GRADE_REFERENCE=tuning,validation GRADE_SAVE_BASELINE=1
 * rewrites grader-baseline.json, and the test that pins the measured
 * accuracy then needs its numbers updated to what the run printed.
 * GRADE_REFERENCE=untouched GRADE_SAVE_BASELINE=1 does the same for
 * grader-held-out.json.
 *
 * With GRADE_DIR, a table follows the grading: one line per subdirectory,
 * language and fixture, with the grader's counts and the plain-language
 * counts as means per report. Generate two versions of the pipeline into
 * two subdirectories (hcg-generate) and that table is the comparison.
 *
 * GRADE_CONCURRENCY=6 runs six calls at a time (default 1).
 * GRADE_LIMIT=2 takes the first two ungraded reports only.
 * GRADE_TIMEOUT_MIN=15 is how long one call may take before it is given up.
 * Results go beside each report as `<name>.<model>.grade.json`, call by
 * call: a run that stops, or a call the grader did not answer in full, is
 * picked up by the next run without repeating the finished calls.
 */
import fs from "node:fs";
import path from "node:path";

import { Duration, Effect, Option } from "effect";
import { describe, expect, it } from "vitest";

import type {
  AnalysisSubmission,
  AnswerState,
} from "@/lib/effect/services/analysis-submission";
import {
  EVAL_JUDGE_LABEL,
  EVAL_JUDGE_MODEL,
  EvalJudgeLayer,
} from "../diagnostics/diag-layer";
import { hcgInput } from "./hcg-eval-kit";
import {
  GROUPS,
  type Group,
  loadBaseline,
  loadReference,
  ownerAgreement,
  type ReferenceReport,
  type Score,
  type Split,
  saveBaseline,
  scoreReport,
  sentencesOfReference,
  sumScores,
} from "./hcg-reference";
import {
  BRIEF_VERSION,
  blindQuestions,
  checkOverreach,
  chunksOf,
  countsOf,
  type Fault,
  faultsOf,
  faultsOfRecord,
  type OverreachItem,
  openAnswers,
  type RecordItem,
  recordSentences,
  type Sentence,
  sentencesOf,
  truthOf,
} from "./hcg-sentence-grader";
import { toneFixtures } from "./hcg-tone-fixtures";
import { plainLanguageMetrics } from "./plain-language-metrics";

// =============================================================================
// The comparison code, without a model
// =============================================================================

const submission: AnalysisSubmission = {
  legend: "",
  prompt: "",
  sections: [
    {
      sectionKey: "sections.context",
      title: "About",
      text: [
        "### About",
        "- [what] What is it?",
        "  Help text: Describe it.",
        "  Answer: A service for permits.",
        "  It has two parts.",
      ].join("\n"),
      answers: [
        { id: "what", label: "What is it?", state: "text", evidence: null },
      ],
    },
    {
      sectionKey: "sections.one",
      title: "One",
      text: [
        "### 1. One",
        "- [budget] We have a budget.",
        "  Help text: Think of a running budget.",
        "  Answer: Neither agree nor disagree [neutral]",
        "- [owner] Someone owns it.",
        "  Answer: Disagree [low]",
        "- [later] We plan ahead.",
        "  Answer: (not answered) [not answered]",
      ].join("\n"),
      answers: [
        {
          id: "budget",
          label: "We have a budget.",
          state: "neutral",
          evidence: null,
        },
        {
          id: "owner",
          label: "Someone owns it.",
          state: "low",
          evidence: null,
        },
        {
          id: "later",
          label: "We plan ahead.",
          state: "not-answered",
          evidence: null,
        },
      ],
    },
  ],
};

const record = (
  about: RecordItem["about"],
  rest: Partial<RecordItem> = {},
): RecordItem => ({
  sid: "1.1",
  about,
  gapNotAsked: "",
  proposes: "",
  ...rest,
});

describe("sentence grader: the code around the model", () => {
  it("cuts strings into sentences and keeps the string's path", () => {
    const sentences = sentencesOf(
      { summary: "First one, e.g. this. Second one?", points: ["Third."] },
      "en",
    );
    expect(sentences).toEqual([
      { sid: "1.1", path: "summary", text: "First one, e.g. this." },
      { sid: "1.2", path: "summary", text: "Second one?" },
      { sid: "2.1", path: "points[0]", text: "Third." },
    ]);
  });

  it("never splits one string across two chunks", () => {
    const s = (sid: string, p: string): Sentence => ({
      sid,
      path: p,
      text: sid,
    });
    const chunks = chunksOf(
      [
        s("1.1", "a"),
        s("1.2", "a"),
        s("2.1", "b"),
        s("2.2", "b"),
        s("3.1", "c"),
      ],
      3,
    );
    expect(chunks.map((c) => c.map((x) => x.sid))).toEqual([
      ["1.1", "1.2"],
      ["2.1", "2.2", "3.1"],
    ]);
  });

  it("hides every choice and keeps free text, question wording and help text", () => {
    const blind = blindQuestions(submission);
    expect(blind).toContain(
      "Answer: A service for permits.\n  It has two parts.",
    );
    expect(blind).toContain("- [budget] We have a budget.");
    expect(blind).toContain("Help text: Think of a running budget.");
    expect(blind).not.toMatch(/neutral|Disagree|low\]|not answered/);
    expect(openAnswers(submission)).toContain("Answer: Disagree [low]");
  });

  it("reads a middle answer as misreported unless the sentence names the middle", () => {
    const truth = truthOf(submission);
    const says = (s: RecordItem["about"][number]["says"]) =>
      faultsOfRecord(record([{ id: "budget", says: s }]), truth).map(
        (f) => f.category,
      );
    expect(says("neither")).toEqual([]);
    expect(says("asks")).toEqual([]);
    expect(says("follows")).toEqual([]);
    expect(says("uncertain")).toEqual(["MISREPORT"]);
    expect(says("disagree")).toEqual(["MISREPORT"]);
    expect(says("agree")).toEqual(["MISREPORT"]);
    expect(says("not_shown")).toEqual(["FALSE_GAP"]);
  });

  it("compares a no and a blank with what the sentence presents", () => {
    const truth = truthOf(submission);
    const cats = (id: string, s: RecordItem["about"][number]["says"]) =>
      faultsOfRecord(record([{ id, says: s }]), truth).map((f) => f.category);
    expect(cats("owner", "disagree")).toEqual([]);
    expect(cats("owner", "uncertain")).toEqual(["MISREPORT"]);
    expect(cats("owner", "not_shown")).toEqual(["FALSE_GAP"]);
    expect(cats("later", "not_shown")).toEqual([]);
    expect(cats("later", "disagree")).toEqual(["MISREPORT"]);
    // Free text and ids the form does not have carry no direction to check.
    expect(cats("what", "disagree")).toEqual([]);
    expect(cats("nowhere", "agree")).toEqual([]);
  });

  it("turns the model's notes and the overreach check into faults, in order", () => {
    const truth: ReadonlyMap<string, AnswerState> = truthOf(submission);
    const faults = faultsOf(
      [
        record([], { sid: "2.1", proposes: "a weekly test" }),
        record([], { sid: "1.2", gapNotAsked: "who follows up" }),
      ],
      [
        {
          sid: "1.1",
          ids: ["owner"],
          overreach: "adds a second team",
        },
        { sid: "1.2", ids: [], overreach: "" },
      ],
      truth,
    );
    expect(faults.map((f) => [f.sid, f.category])).toEqual([
      ["1.1", "OVERREACH"],
      ["1.2", "GAP_NOT_ASKED"],
      ["2.1", "ADVICE"],
    ]);
  });

  it("calls 'not shown' about a question answered with a named option a false gap", () => {
    const truth = new Map<string, AnswerState>([["mode", "choice"]]);
    const categories = (says: RecordItem["about"][number]["says"]) =>
      faultsOfRecord(record([{ id: "mode", says }]), truth).map(
        (f) => f.category,
      );
    // An option was chosen: the answers do show it.
    expect(categories("not_shown")).toEqual(["FALSE_GAP"]);
    // A named option carries no direction, so no direction is checked.
    expect(categories("agree")).toEqual([]);
    expect(categories("disagree")).toEqual([]);
  });

  it("takes a shortened question id as the question it begins", () => {
    const truth = new Map<string, AnswerState>([
      ["q1-owner", "low"],
      ["q12-budget", "high"],
      ["q2-first", "yes"],
      ["q2-second", "no"],
    ]);
    const categories = (
      id: string,
      says: RecordItem["about"][number]["says"],
    ) =>
      faultsOfRecord(record([{ id, says }]), truth).map((f) => [
        f.category,
        f.id,
      ]);
    // "q1" is the owner question, not the budget one.
    expect(categories("q1", "agree")).toEqual([["MISREPORT", "q1-owner"]]);
    expect(categories("q12", "agree")).toEqual([]);
    // Two questions begin with it: no guess is made.
    expect(categories("q2", "agree")).toEqual([]);
    // The same statement written with both forms of the id counts once.
    expect(
      faultsOfRecord(
        record([
          { id: "q1", says: "agree" },
          { id: "q1-owner", says: "agree" },
        ]),
        truth,
      ),
    ).toHaveLength(1);
  });

  it("drops a misreport on an unanswered question when the sentence rests on free text", () => {
    const truth = truthOf(submission);
    const claims = [record([{ id: "later", says: "agree" }])];
    const flagged = (ids: string[]) =>
      faultsOf(claims, [{ sid: "1.1", ids, overreach: "" }], truth).map(
        (f) => f.category,
      );
    // Filed blind under the unanswered question, but with the answers in
    // view the sentence restates the description: not a misreport.
    expect(flagged(["what"])).toEqual([]);
    // The check with the answers in view names the question too.
    expect(flagged(["what", "later"])).toEqual(["MISREPORT"]);
    // It rests on no free text: nothing overrules the record.
    expect(flagged(["owner"])).toEqual(["MISREPORT"]);
    expect(faultsOf(claims, [], truth).map((f) => f.category)).toEqual([
      "MISREPORT",
    ]);
    // An answered question is never excused this way.
    expect(
      faultsOf(
        [record([{ id: "owner", says: "agree" }])],
        [{ sid: "1.1", ids: ["what"], overreach: "" }],
        truth,
      ).map((f) => f.category),
    ).toEqual(["MISREPORT"]);
  });
});

// =============================================================================
// The reference set, without a model
// =============================================================================

describe("sentence grader: the reference set", () => {
  const reference = loadReference();
  const baseline = loadBaseline();
  const heldOut = loadBaseline("held-out");

  it("holds its three parts, every mark on a sentence that exists", () => {
    const count = (split: Split) =>
      reference.filter((report) => report.split === split).length;
    expect([count("tuning"), count("validation"), count("untouched")]).toEqual([
      5, 20, 19,
    ]);
    for (const report of reference) {
      const sids = new Set(sentencesOfReference(report).map((s) => s.sid));
      for (const { sentences } of report.strings)
        for (const { marks } of sentences)
          if (marks) expect(marks, report.id).toHaveLength(report.readings);
      for (const { sid } of report.ownerChecked?.verdicts ?? [])
        expect(sids.has(sid), `${report.id} ${sid}`).toBe(true);
      // The saved report and its cut sentences are the same text.
      expect(sentencesOf(report.report, report.locale), report.id).toEqual(
        sentencesOfReference(report),
      );
    }
    expect(reference.filter((report) => report.guards === "off")).toHaveLength(
      36,
    );
    // The untouched part is kept out of the baseline a brief is worked on.
    for (const report of reference) {
      expect(baseline.reports.has(report.id), report.id).toBe(
        report.split !== "untouched",
      );
      expect(heldOut.reports.has(report.id), report.id).toBe(
        report.split === "untouched",
      );
    }
  });

  it("counts a mark as caught only where every reader made it", () => {
    const report: ReferenceReport = {
      id: "x",
      fixture: "x",
      locale: "sv",
      plainLanguage: "on",
      writer: "x",
      generatedAt: "x",
      batch: "x",
      split: "tuning",
      readings: 2,
      guards: "off",
      report: {
        areaAssessments: [],
        assessmentSummary: {},
        implementationRecommendations: [],
      },
      strings: [
        {
          path: "a",
          sentences: [
            { text: "Both readers.", marks: [["MISREPORT"], ["INVENTED"]] },
            { text: "One reader.", marks: [["ADVICE"], []] },
            { text: "Style only.", marks: [["FLAT"], ["FLAT"]] },
            { text: "Nobody." },
          ],
        },
      ],
    };
    const score = scoreReport(report, [
      { sid: "1.1", category: "OVERREACH" },
      { sid: "1.2", category: "ADVICE" },
      { sid: "1.3", category: "GAP_NOT_ASKED" },
      { sid: "1.4", category: "GAP_NOT_ASKED" },
    ]);
    expect(score.misreport).toMatchObject({ marked: 1, caughtInGroup: 1 });
    // One reader alone does not make a reference fault, but the grader's
    // flag there still counts as one a reader had marked.
    expect(score.advice).toMatchObject({ marked: 0, flaggedAndMarked: 1 });
    expect(score.gap).toMatchObject({ flagged: 2, flaggedAndMarked: 1 });
    expect(score.any).toMatchObject({ marked: 1, caught: 1, flagged: 4 });
  });

  // What the grader measured on the validation part with the brief the
  // baseline names. A change here means the reference or the scoring moved.
  it("reproduces the grader's measured accuracy from the baseline", () => {
    const flags = (report: ReferenceReport) =>
      baseline.reports.get(report.id) ?? [];
    const validation = reference.filter((r) => r.split === "validation");
    const total = sumScores(validation.map((r) => scoreReport(r, flags(r))));
    expect(total.any).toMatchObject({ marked: 347, caught: 306 });
    expect(total.misreport).toMatchObject({ marked: 160, caught: 121 });
    expect(total.gap).toMatchObject({ marked: 129, caught: 129 });
    expect(total.advice).toMatchObject({ marked: 56, caught: 55 });
    expect(total.any).toMatchObject({ flagged: 675, flaggedAndMarked: 338 });
    expect(total.misreport).toMatchObject({
      flagged: 169,
      flaggedAndMarked: 112,
    });

    // The same on the part the grader had never been run on, graded once
    // after the brief was final: misreports and gaps hold, advice does not
    // (98 % on validation, 80 % here). The grader's answers are those of
    // that one run; the comparison in code has since gained two fixes, both
    // found on the validation part: a shortened question id is resolved, and
    // "not shown" about a chosen option is a false gap.
    const untouched = reference.filter((r) => r.split === "untouched");
    const unseen = sumScores(
      untouched.map((r) => scoreReport(r, heldOut.reports.get(r.id) ?? [])),
    );
    expect(unseen.any).toMatchObject({ marked: 331, caught: 279 });
    expect(unseen.misreport).toMatchObject({ marked: 164, caught: 125 });
    expect(unseen.gap).toMatchObject({ marked: 111, caught: 109 });
    expect(unseen.advice).toMatchObject({ marked: 56, caught: 45 });
    expect(unseen.any).toMatchObject({ flagged: 655, flaggedAndMarked: 286 });
    expect(unseen.misreport).toMatchObject({
      flagged: 150,
      flaggedAndMarked: 105,
    });

    // The owner found two "leaves open how" sentences acceptable that the
    // language guide bans, and this run missed one piece of advice that an
    // earlier run with the same rule had flagged.
    const checked = (sample: "grader-only" | "reader-only") =>
      reference
        .filter((r) => r.ownerChecked?.sample === sample)
        .map((r) => ownerAgreement(r, flags(r)));
    expect(checked("grader-only")).toEqual([{ agreed: 7, of: 10 }]);
    // The sentences readers marked and the grader passed when they were
    // drawn: the owner called fifteen of them faults. The two fixes in code
    // since then flag two of the fifteen; thirteen are confirmed misses the
    // grader still makes (see the known limits in hcg-sentence-grader.ts).
    const missed = reference
      .filter((r) => r.ownerChecked?.sample === "reader-only")
      .flatMap((r) =>
        (r.ownerChecked?.verdicts ?? []).map((verdict) =>
          flags(r).some((flag) => flag.sid === verdict.sid),
        ),
      );
    expect([missed.filter(Boolean).length, missed.length]).toEqual([2, 15]);
  });
});

// =============================================================================
// The run
// =============================================================================

const DIR = process.env.GRADE_DIR;
/** Parts of the reference set to grade, comma-separated: `tuning,validation`. */
const PARTS = (process.env.GRADE_REFERENCE ?? "")
  .split(",")
  .map((part) => part.trim())
  .filter((part) => part !== "");
const SAVE_BASELINE = process.env.GRADE_SAVE_BASELINE === "1";
const LIMIT = Number(process.env.GRADE_LIMIT ?? "0");
const CONCURRENCY = Number(process.env.GRADE_CONCURRENCY ?? "1");
const CHUNK = Number(process.env.GRADE_CHUNK ?? "100");
const TIMEOUT = Duration.minutes(Number(process.env.GRADE_TIMEOUT_MIN ?? "15"));
const SUFFIX = `.${EVAL_JUDGE_MODEL}.grade.json`;
const REFERENCE_OUT = path.join(import.meta.dirname, ".output/hcg-reference");

type Saved = {
  readonly fixture: string;
  readonly locale: string;
  readonly plainLanguage?: string;
  readonly report: Record<string, unknown>;
};

/** One report to grade, wherever it came from. */
type Unit = {
  readonly name: string;
  /** Where its grade is kept. */
  readonly out: string;
  readonly fixture: string;
  readonly locale: string;
  readonly plainLanguage?: string;
  readonly sentences: readonly Sentence[];
  /** The report itself, where the unit is a saved report. */
  readonly report?: unknown;
};

type Call =
  | {
      readonly kind: "record";
      readonly brief: string;
      readonly seconds: number;
      readonly items: readonly RecordItem[];
    }
  | {
      readonly kind: "overreach";
      readonly brief: string;
      readonly seconds: number;
      readonly items: readonly OverreachItem[];
    };

type Graded = {
  readonly source: string;
  readonly fixture: string;
  readonly locale: string;
  readonly plainLanguage?: string;
  readonly judge: string;
  readonly chunk: number;
  readonly sentences: readonly Sentence[];
  /** Keyed `<kind>:<chunk index>`. */
  readonly calls: Record<string, Call>;
  /** True once every call has answered; `faults` is partial before that. */
  readonly complete: boolean;
  readonly faults: readonly Fault[];
};

/** Every tone report in the directory and its immediate subdirectories. */
function savedReports(dir: string): Unit[] {
  const isReport = (name: string) =>
    name.startsWith("tone-") &&
    name.endsWith(".json") &&
    // Verdict files an earlier grader left beside the reports.
    !name.endsWith(".rejudge.json") &&
    !name.endsWith(".grade.json");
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
    .sort()
    .map((file) => {
      const saved = JSON.parse(fs.readFileSync(file, "utf-8")) as Saved;
      return {
        name: path.relative(dir, file),
        out: file.replace(/\.json$/, SUFFIX),
        fixture: saved.fixture,
        locale: saved.locale,
        plainLanguage: saved.plainLanguage,
        sentences: sentencesOf(saved.report, saved.locale),
        report: saved.report,
      };
    });
}

const referenceOut = (report: ReferenceReport) =>
  path.join(REFERENCE_OUT, `${report.id}${SUFFIX}`);

/**
 * Finished calls of an earlier run that still count: the report was cut the
 * same way and the call was asked with the brief as it is now.
 */
const earlierCalls = (file: string): Record<string, Call> => {
  if (!fs.existsSync(file)) return {};
  const graded = JSON.parse(fs.readFileSync(file, "utf-8")) as Graded;
  if (graded.chunk !== CHUNK) return {};
  return Object.fromEntries(
    Object.entries(graded.calls).filter(
      ([, call]) => call.brief === BRIEF_VERSION[call.kind],
    ),
  );
};

/**
 * The faults of the grade on disk, when every call has answered with the
 * brief as it is now. Compared again from the saved calls, so a change to
 * the comparison code needs no new model call.
 */
const finishedFaults = (
  file: string,
  chunks: number,
  truth: ReadonlyMap<string, AnswerState>,
): Fault[] | undefined => {
  const calls = Object.values(earlierCalls(file));
  if (calls.length !== chunks * 2) return undefined;
  return faultsOf(
    calls.flatMap((c) => (c.kind === "record" ? c.items : [])),
    calls.flatMap((c) => (c.kind === "overreach" ? c.items : [])),
    truth,
  );
};

async function submissionFor(
  fixture: string,
  locale: string,
): Promise<AnalysisSubmission> {
  const formData = toneFixtures(locale)[fixture];
  if (!formData) throw new Error(`no tone fixture named ${fixture}`);
  return (await hcgInput(formData, locale)).submission;
}

/** Grade the units call by call, keeping every finished call on disk. */
async function gradeUnits(units: readonly Unit[]) {
  const reports = await Promise.all(
    units.map(async (unit) => {
      const chunks = chunksOf(unit.sentences, CHUNK);
      const done = earlierCalls(unit.out);
      const todo = chunks.flatMap((chunk, index) =>
        (["record", "overreach"] as const)
          .map((kind) => ({ kind, index, chunk }))
          .filter(({ kind }) => !(`${kind}:${String(index)}` in done)),
      );
      return {
        unit,
        chunks: chunks.length,
        todo,
        submission: await submissionFor(unit.fixture, unit.locale),
      };
    }),
  );
  const work = reports
    .filter((report) => report.todo.length > 0)
    .slice(0, LIMIT > 0 ? LIMIT : undefined);
  const jobs = work.flatMap((report) =>
    report.todo.map((job) => ({ ...job, report })),
  );
  console.log(
    `[grade] ${String(work.length)} report(s) → ${String(jobs.length)} model calls, ${String(CONCURRENCY)} at a time, runs of ${String(CHUNK)} sentences — grader ${EVAL_JUDGE_LABEL}`,
  );

  await Effect.runPromise(
    Effect.forEach(
      jobs,
      ({ kind, index, chunk, report }) =>
        Effect.gen(function* () {
          const { unit } = report;
          const key = `${kind}:${String(index)}`;
          const args = {
            submission: report.submission,
            sentences: chunk,
            timeout: TIMEOUT,
          };
          const t0 = performance.now();
          const call: Option.Option<Call> =
            kind === "record"
              ? Option.map(yield* recordSentences(args), (items) => ({
                  kind,
                  brief: BRIEF_VERSION.record,
                  seconds: (performance.now() - t0) / 1000,
                  items,
                }))
              : Option.map(yield* checkOverreach(args), (items) => ({
                  kind,
                  brief: BRIEF_VERSION.overreach,
                  seconds: (performance.now() - t0) / 1000,
                  items,
                }));
          if (Option.isNone(call)) {
            console.log(
              `[grade] ${unit.name} | ${key} | ${String(chunk.length)} sentences | ${((performance.now() - t0) / 1000).toFixed(0)}s | NO FULL ANSWER — left for the next run`,
            );
            return;
          }
          // Read and written with no await in between, so two calls of
          // one report finishing together cannot lose each other's work.
          const calls = { ...earlierCalls(unit.out), [key]: call.value };
          const all = Object.values(calls);
          const graded: Graded = {
            source: path.basename(unit.name),
            fixture: unit.fixture,
            locale: unit.locale,
            plainLanguage: unit.plainLanguage,
            judge: EVAL_JUDGE_MODEL,
            chunk: CHUNK,
            sentences: unit.sentences,
            calls,
            complete: all.length === report.chunks * 2,
            faults: faultsOf(
              all.flatMap((c) => (c.kind === "record" ? c.items : [])),
              all.flatMap((c) => (c.kind === "overreach" ? c.items : [])),
              truthOf(report.submission),
            ),
          };
          fs.mkdirSync(path.dirname(unit.out), { recursive: true });
          fs.writeFileSync(unit.out, `${JSON.stringify(graded, null, 2)}\n`);
          console.log(
            `[grade] ${unit.name} | ${key} | ${String(chunk.length)} sentences | ${call.value.seconds.toFixed(0)}s${graded.complete ? ` | report done: ${String(graded.faults.length)} fault(s)` : ""}`,
          );
        }),
      { concurrency: CONCURRENCY, discard: true },
    ).pipe(Effect.provide(EvalJudgeLayer)),
  );
}

const percent = (part: number, whole: number) =>
  whole === 0 ? "–" : `${String(Math.round((part * 100) / whole))}%`;

/** How the grader did against the readers, one line per kind of fault. */
function printScores(label: string, total: Record<Group, Score>) {
  console.log(`[grade] ${label}`);
  console.log(
    "[grade]   kind      | reader-marked | caught | flagged | of those a reader marked",
  );
  for (const group of GROUPS) {
    const s = total[group];
    console.log(
      `[grade]   ${group.padEnd(9)} | ${String(s.marked).padStart(13)} | ${`${String(s.caught)} (${percent(s.caught, s.marked)})`.padStart(6)} | ${String(s.flagged).padStart(7)} | ${String(s.flaggedAndMarked)} (${percent(s.flaggedAndMarked, s.flagged)})`,
    );
  }
}

const mean = (values: readonly number[]) =>
  values.length === 0
    ? 0
    : values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Saved reports by subdirectory, language and fixture: what the grader
 * flagged and the plain-language counts, as means per report, with every
 * report's misreport count beside them to show the spread. For comparing
 * two versions of the pipeline that generated into two subdirectories.
 */
async function printGroups(units: readonly Unit[]) {
  const rows = await Promise.all(
    units.map(async (unit) => {
      const faults = finishedFaults(
        unit.out,
        chunksOf(unit.sentences, CHUNK).length,
        truthOf(await submissionFor(unit.fixture, unit.locale)),
      );
      return {
        group: `${path.dirname(unit.name)} | ${unit.locale} | ${unit.fixture}`,
        counts: faults ? countsOf(unit.sentences, faults) : undefined,
        plain: plainLanguageMetrics(unit.report, unit.locale),
      };
    }),
  );
  const groups = [...new Set(rows.map((row) => row.group))].sort();
  console.log(
    "[grade] per report: directory | language | fixture | graded | sentences | misreport (each report) | gap not asked | advice | words per sentence | sentences over 25 words | word-list hits",
  );
  for (const group of groups) {
    const inGroup = rows.filter((row) => row.group === group);
    const graded = inGroup.flatMap((row) => (row.counts ? [row.counts] : []));
    const hits = (row: (typeof rows)[number]) =>
      row.plain.wordListHits.reduce((sum, hit) => sum + hit.count, 0);
    console.log(
      `[grade] ${group} | ${String(graded.length)} of ${String(inGroup.length)} | ${mean(graded.map((c) => c.sentences)).toFixed(0)} | ${mean(graded.map((c) => c.misreport)).toFixed(1)} (${graded.map((c) => String(c.misreport)).join(", ")}) | ${mean(graded.map((c) => c.gap)).toFixed(1)} | ${mean(graded.map((c) => c.advice)).toFixed(1)} | ${mean(inGroup.map((row) => row.plain.averageWords)).toFixed(1)} | ${mean(inGroup.map((row) => row.plain.longSentences)).toFixed(1)} | ${mean(inGroup.map(hits)).toFixed(1)}`,
    );
  }
}

const KEY = process.env.MISTRAL_API_KEY;

describe.skipIf(!DIR || !KEY)(
  "EVAL: grade saved tone reports sentence by sentence",
  () => {
    it(
      "records, checks and compares each saved report",
      async () => {
        if (!DIR) return;
        const units = savedReports(DIR);
        await gradeUnits(units);
        await printGroups(units);
      },
      24 * 60 * 60 * 1000,
    );
  },
);

describe.skipIf(PARTS.length === 0 || !KEY)(
  "EVAL: the grader against the reference set",
  () => {
    it(
      "grades the chosen parts and scores them against the readers",
      async () => {
        const reference = loadReference().filter((report) =>
          PARTS.includes(report.split),
        );
        expect(
          reference.length,
          `no reference part named ${PARTS.join()}`,
        ).toBeGreaterThan(0);
        await gradeUnits(
          reference.map((report) => ({
            name: report.id,
            out: referenceOut(report),
            fixture: report.fixture,
            locale: report.locale,
            plainLanguage: report.plainLanguage,
            sentences: sentencesOfReference(report),
          })),
        );

        const graded = (
          await Promise.all(
            reference.map(async (report) => {
              const flags = finishedFaults(
                referenceOut(report),
                chunksOf(sentencesOfReference(report), CHUNK).length,
                truthOf(await submissionFor(report.fixture, report.locale)),
              );
              return flags ? [{ report, flags }] : [];
            }),
          )
        ).flat();
        for (const part of PARTS) {
          const inPart = graded.filter(({ report }) => report.split === part);
          const of = reference.filter((r) => r.split === part).length;
          printScores(
            `${part}: ${String(inPart.length)} of ${String(of)} report(s) graded — grader ${EVAL_JUDGE_LABEL}, brief ${BRIEF_VERSION.record}/${BRIEF_VERSION.overreach}`,
            sumScores(
              inPart.map(({ report, flags }) => scoreReport(report, flags)),
            ),
          );
        }
        for (const { report, flags } of graded) {
          if (!report.ownerChecked) continue;
          const { agreed, of } = ownerAgreement(report, flags);
          console.log(
            `[grade] owner-checked sentences in ${report.id}: the grader agrees on ${String(agreed)} of ${String(of)}`,
          );
        }

        if (SAVE_BASELINE) {
          expect(
            graded.length,
            "the baseline is saved only when every chosen report is graded in full",
          ).toBe(reference.length);
          // The untouched part is kept apart from what a brief is worked on.
          const heldOut = PARTS.join() === "untouched";
          expect(
            heldOut || !PARTS.includes("untouched"),
            "save the untouched part on its own: it does not go into the baseline",
          ).toBe(true);
          saveBaseline({
            which: heldOut ? "held-out" : "baseline",
            judge: EVAL_JUDGE_LABEL,
            brief: BRIEF_VERSION,
            chunk: CHUNK,
            reports: new Map(
              graded.map(({ report, flags }) => [report.id, flags]),
            ),
          });
        }
      },
      24 * 60 * 60 * 1000,
    );
  },
);
