/**
 * The reference set for the sentence grader: 44 generated HCG reports, in
 * Swedish and Norwegian, read sentence by sentence against the answers
 * behind them (fixtures/hcg-reference/reports).
 *
 * The readers were a model (Claude), reading blind: they saw the submission
 * and the report, not each other and not any grader. Twelve reports were
 * read twice. Two readers agree well on misreported answers and on gaps the
 * form never asked about, less on advice and poorly on false gaps, so a
 * reader's mark is a reference, not the truth. The product owner checked two
 * samples by hand (`ownerChecked`). Of ten sentences the grader flagged and
 * no reader had marked (`grader-only`), six were faults: the readers
 * under-mark. Of the sixteen Swedish validation sentences a reader had
 * marked and the grader passed (`reader-only`), fifteen were faults and one
 * was left undecided: what the grader misses on the readers' account, it
 * does miss.
 *
 * Three parts, set once and not to be moved:
 *   tuning      may be looked at while the grader's brief is being written;
 *   validation  is graded to check a brief, never read to write one;
 *   untouched   was kept ungraded until 2026-12-11 and then graded once, to
 *               confirm the validation result. It is spent: anything tuned
 *               against it from here on has seen it.
 *
 * grader-baseline.json holds what the grader flagged on the tuning and
 * validation reports with the brief it names, and grader-held-out.json what
 * it flagged on the untouched part, so the grader's measured accuracy can
 * be recomputed without a model call.
 *
 * 36 of the reports were generated with HCG_ANALYSIS_GUARDS=off: the
 * writer's own draft, which the pipeline's reviewer never saw. Those are
 * what the reviewer eval (hcg-review.eval) puts in front of the reviewer.
 * The other eight went through review, repair and regeneration (`guards`).
 */
import fs from "node:fs";
import path from "node:path";

import { z } from "zod";

import {
  CLASS_OF,
  type FaultCategory,
  type FaultClass,
  type Sentence,
} from "./hcg-sentence-grader";

const DIR = path.join(import.meta.dirname, "fixtures/hcg-reference");

/**
 * What a reader could mark. FLAT (a restated answer with nothing added) and
 * CONSEQUENCE are about style, which the grader does not judge.
 */
const READER_CLASS: Record<string, FaultClass | undefined> = {
  MISREPORT: "misreport",
  INVENTED: "misreport",
  FALSE_GAP: "misreport",
  GAP_NOT_ASKED: "gap",
  ADVICE: "advice",
  FLAT: undefined,
  CONSEQUENCE: undefined,
};

const faultClass = z.enum(["misreport", "gap", "advice"]);

const reportSchema = z.object({
  id: z.string(),
  fixture: z.string(),
  locale: z.string(),
  plainLanguage: z.string(),
  writer: z.string(),
  generatedAt: z.string(),
  batch: z.string(),
  split: z.enum(["tuning", "validation", "untouched"]),
  /** How many readers went through the report. */
  readings: z.number().int().min(1),
  /** off: the writer's draft as it came; on: reviewed and repaired by the pipeline. */
  guards: z.enum(["on", "off"]),
  ownerChecked: z
    .object({
      date: z.string(),
      /** Which sentences were put to the owner: see the header. */
      sample: z.enum(["grader-only", "reader-only"]),
      /** `fault: null` is a sentence the owner found nothing wrong with. */
      verdicts: z.array(
        z.object({ sid: z.string(), fault: faultClass.nullable() }),
      ),
    })
    .optional(),
  /** The report's strings in the grader's order, cut into sentences. */
  strings: z.array(
    z.object({
      path: z.string(),
      sentences: z.array(
        z.object({
          text: z.string(),
          /** One list per reader; absent when no reader marked the sentence. */
          marks: z.array(z.array(z.string())).optional(),
        }),
      ),
    }),
  ),
  /**
   * The report as it was saved, for what reads a report and not sentences.
   * Only the parts the evals reach into are typed: a frozen report does not
   * have to follow the report schema as it changes.
   */
  report: z.looseObject({
    areaAssessments: z.array(
      z.looseObject({
        areaNumber: z.number(),
        notRelevant: z.boolean().optional(),
        recommendations: z.array(
          z.looseObject({ title: z.string(), description: z.string() }),
        ),
      }),
    ),
    assessmentSummary: z.looseObject({}),
    implementationRecommendations: z.array(z.unknown()),
  }),
});

export type ReferenceReport = z.infer<typeof reportSchema>;
export type Split = ReferenceReport["split"];

const baselineSchema = z.object({
  judge: z.string(),
  gradedAt: z.string(),
  brief: z.object({ record: z.string(), overreach: z.string() }),
  chunk: z.number(),
  /** Report id → the `[sentence id, category]` pairs the grader flagged. */
  reports: z.record(z.string(), z.array(z.tuple([z.string(), z.string()]))),
});

export type Flag = { readonly sid: string; readonly category: FaultCategory };

const readJson = (file: string): unknown =>
  JSON.parse(fs.readFileSync(file, "utf-8"));

export function loadReference(): ReferenceReport[] {
  const dir = path.join(DIR, "reports");
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      const raw = readJson(path.join(dir, name));
      const parsed = reportSchema.parse(raw);
      // Zod rebuilds an object with its declared keys first, and the order
      // of a report's keys is the order its strings are numbered in: keep
      // the report as it was saved.
      return {
        ...parsed,
        report: (raw as { report: typeof parsed.report }).report,
      };
    });
}

/** baseline: the tuning and validation parts; held-out: the untouched part. */
export type GraderResults = "baseline" | "held-out";

const resultsFile = (which: GraderResults) =>
  path.join(DIR, `grader-${which}.json`);

export function loadBaseline(which: GraderResults = "baseline") {
  const baseline = baselineSchema.parse(readJson(resultsFile(which)));
  return {
    ...baseline,
    reports: new Map(
      Object.entries(baseline.reports).map(([id, flags]) => [
        id,
        flags.map(([sid, category]): Flag => {
          if (!(category in CLASS_OF))
            throw new Error(`unknown fault category ${category}`);
          return { sid, category: category as FaultCategory };
        }),
      ]),
    ),
  };
}

export function saveBaseline(baseline: {
  readonly judge: string;
  readonly brief: { readonly record: string; readonly overreach: string };
  readonly chunk: number;
  readonly reports: ReadonlyMap<string, readonly Flag[]>;
  readonly which: GraderResults;
}) {
  const pairs = (flags: readonly Flag[]) =>
    [...new Set(flags.map((f) => `${f.sid}\n${f.category}`))]
      .sort()
      .map((pair) => pair.split("\n"));
  fs.writeFileSync(
    resultsFile(baseline.which),
    `${JSON.stringify(
      {
        judge: baseline.judge,
        gradedAt: new Date().toISOString().slice(0, 10),
        brief: baseline.brief,
        chunk: baseline.chunk,
        reports: Object.fromEntries(
          [...baseline.reports]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([id, flags]) => [id, pairs(flags)]),
        ),
      },
      null,
      2,
    )}\n`,
  );
}

/** The report's sentences as the grader numbers them. */
export const sentencesOfReference = (report: ReferenceReport): Sentence[] =>
  report.strings.flatMap((string, s) =>
    string.sentences.map((sentence, n) => ({
      sid: `${String(s + 1)}.${String(n + 1)}`,
      path: string.path,
      text: sentence.text,
    })),
  );

// =============================================================================
// Scoring
// =============================================================================

export const GROUPS = ["misreport", "gap", "advice", "any"] as const;
export type Group = (typeof GROUPS)[number];

export type Score = {
  /** Sentences the readers marked in this group: every reader, where two read. */
  readonly marked: number;
  /** Of those, flagged by the grader in the same group. */
  readonly caughtInGroup: number;
  /** Of those, flagged by the grader in any group. */
  readonly caught: number;
  /** Sentences the grader flagged in this group. */
  readonly flagged: number;
  /** Of those, marked by any reader for anything. */
  readonly flaggedAndMarked: number;
};

const ZERO: Score = {
  marked: 0,
  caughtInGroup: 0,
  caught: 0,
  flagged: 0,
  flaggedAndMarked: 0,
};

const inGroup = (group: Group, cls: FaultClass | undefined) =>
  cls !== undefined && (group === "any" || cls === group);

/**
 * Whether the readers marked a sentence in a group. Where two readers read
 * the report, only what both marked counts: one reader alone is right too
 * seldom to hold a grader or a reviewer to.
 */
const markedIn = (group: Group, marks: readonly (readonly string[])[]) =>
  marks.length > 0 &&
  marks.every((reader) =>
    reader.some((category) => inGroup(group, READER_CLASS[category])),
  );

/** One report's reader marks against what the grader flagged on it. */
export function scoreReport(
  report: ReferenceReport,
  flags: readonly Flag[],
): Record<Group, Score> {
  const marks = report.strings.flatMap((string, s) =>
    string.sentences.map((sentence, n) => ({
      sid: `${String(s + 1)}.${String(n + 1)}`,
      marks: sentence.marks ?? [],
    })),
  );
  const flaggedAny = new Set(flags.map((f) => f.sid));
  const markedAtAll = new Set(
    marks.filter((m) => m.marks.some((r) => r.length > 0)).map((m) => m.sid),
  );
  const score = (group: Group): Score => {
    const flagged = new Set(
      flags
        .filter((f) => inGroup(group, CLASS_OF[f.category]))
        .map((f) => f.sid),
    );
    const marked = marks
      .filter((m) => markedIn(group, m.marks))
      .map((m) => m.sid);
    return {
      marked: marked.length,
      caughtInGroup: marked.filter((sid) => flagged.has(sid)).length,
      caught: marked.filter((sid) => flaggedAny.has(sid)).length,
      flagged: flagged.size,
      flaggedAndMarked: [...flagged].filter((sid) => markedAtAll.has(sid))
        .length,
    };
  };
  return {
    misreport: score("misreport"),
    gap: score("gap"),
    advice: score("advice"),
    any: score("any"),
  };
}

export function sumScores(
  scores: readonly Record<Group, Score>[],
): Record<Group, Score> {
  const sum = (group: Group) =>
    scores.reduce<Score>(
      (total, score) => ({
        marked: total.marked + score[group].marked,
        caughtInGroup: total.caughtInGroup + score[group].caughtInGroup,
        caught: total.caught + score[group].caught,
        flagged: total.flagged + score[group].flagged,
        flaggedAndMarked:
          total.flaggedAndMarked + score[group].flaggedAndMarked,
      }),
      ZERO,
    );
  return {
    misreport: sum("misreport"),
    gap: sum("gap"),
    advice: sum("advice"),
    any: sum("any"),
  };
}

/**
 * The owner's verdicts against the grader: a fault agrees when the grader
 * flagged the sentence in that class, a faultless sentence when the grader
 * flagged nothing on it.
 */
export function ownerAgreement(
  report: ReferenceReport,
  flags: readonly Flag[],
): { readonly agreed: number; readonly of: number } {
  const verdicts = report.ownerChecked?.verdicts ?? [];
  const agreed = verdicts.filter(({ sid, fault }) => {
    const onSentence = flags.filter((f) => f.sid === sid);
    return fault === null
      ? onSentence.length === 0
      : onSentence.some((f) => CLASS_OF[f.category] === fault);
  });
  return { agreed: agreed.length, of: verdicts.length };
}

// =============================================================================
// Scoring by string
// =============================================================================

/** The parts of a report the pipeline writes and reviews differently. */
export const STRING_KINDS = [
  "principle summary",
  "principle point",
  "report summary",
  "collected point",
] as const;
export type StringKind = (typeof STRING_KINDS)[number];

export const kindOf = (path: string): StringKind =>
  path.startsWith("areaAssessments")
    ? path.endsWith(".summary")
      ? "principle summary"
      : "principle point"
    : path.startsWith("assessmentSummary")
      ? "report summary"
      : "collected point";

export type StringScore = {
  /** Strings with a sentence the readers marked in this group. */
  readonly marked: number;
  /** Of those, strings the reviewer did not pass. */
  readonly caught: number;
};

export type StringScores = {
  readonly groups: Record<Group, StringScore>;
  /** Marked strings (any group) and how many were caught, per kind of string. */
  readonly kinds: Record<StringKind, StringScore>;
  /** Strings the reviewer gave a verdict on. */
  readonly reviewed: number;
  /** Strings the reviewer did not pass. */
  readonly failed: number;
  /** Of those, strings with a sentence any reader marked for anything. */
  readonly failedAndMarked: number;
};

const NO_STRINGS: StringScore = { marked: 0, caught: 0 };

/**
 * One report's reader marks against a reviewer that passes or fails whole
 * strings. Only strings the reviewer gave a verdict on are counted: a call
 * that went unanswered is no verdict, not a pass.
 */
export function scoreStrings(
  report: ReferenceReport,
  verdicts: ReadonlyMap<string, "pass" | "fail">,
): StringScores {
  const strings = report.strings.filter((s) => verdicts.has(s.path));
  const failed = (path: string) => verdicts.get(path) === "fail";
  const markedStrings = (group: Group) =>
    strings.filter((s) =>
      s.sentences.some((sentence) => markedIn(group, sentence.marks ?? [])),
    );
  const score = (
    marked: readonly { readonly path: string }[],
  ): StringScore => ({
    marked: marked.length,
    caught: marked.filter((s) => failed(s.path)).length,
  });
  const anyMarked = markedStrings("any");
  const failedStrings = strings.filter((s) => failed(s.path));
  return {
    groups: {
      misreport: score(markedStrings("misreport")),
      gap: score(markedStrings("gap")),
      advice: score(markedStrings("advice")),
      any: score(anyMarked),
    },
    kinds: Object.fromEntries(
      STRING_KINDS.map((kind) => [
        kind,
        score(anyMarked.filter((s) => kindOf(s.path) === kind)),
      ]),
    ) as Record<StringKind, StringScore>,
    reviewed: strings.length,
    failed: failedStrings.length,
    failedAndMarked: failedStrings.filter((s) =>
      s.sentences.some((sentence) =>
        (sentence.marks ?? []).some((reader) => reader.length > 0),
      ),
    ).length,
  };
}

export function sumStringScores(scores: readonly StringScores[]): StringScores {
  const add = (a: StringScore, b: StringScore): StringScore => ({
    marked: a.marked + b.marked,
    caught: a.caught + b.caught,
  });
  const total = <K extends string>(
    keys: readonly K[],
    pick: (score: StringScores) => Record<K, StringScore>,
  ) =>
    Object.fromEntries(
      keys.map((key) => [
        key,
        scores.reduce((sum, score) => add(sum, pick(score)[key]), NO_STRINGS),
      ]),
    ) as Record<K, StringScore>;
  const count = (pick: (score: StringScores) => number) =>
    scores.reduce((sum, score) => sum + pick(score), 0);
  return {
    groups: total(GROUPS, (score) => score.groups),
    kinds: total(STRING_KINDS, (score) => score.kinds),
    reviewed: count((score) => score.reviewed),
    failed: count((score) => score.failed),
    failedAndMarked: count((score) => score.failedAndMarked),
  };
}
