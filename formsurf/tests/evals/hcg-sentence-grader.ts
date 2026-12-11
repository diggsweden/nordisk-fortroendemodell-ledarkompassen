/**
 * The sentence grader: what an eval scores an HCG report with.
 *
 * The pipeline's reviewer is asked to judge, and judges with the pipeline's
 * own brief. This asks a model to record instead, and lets code do the
 * comparing:
 *
 * 1. `recordSentences` — the model sees every question (wording, help text,
 *    free-text answers) but NOT what the respondents chose. Per sentence it
 *    records which questions the sentence is about and what the sentence
 *    presents as the answer. A model that cannot see the answer cannot lean on
 *    it. In the same pass it notes a gap claimed about a matter no question
 *    asks, and a measure the sentence proposes.
 * 2. `checkOverreach` — one narrow question with the answers visible: does the
 *    sentence attribute more than was answered?
 * 3. `faultsOf` — code compares the record with the true answer states.
 *
 * Nothing here shares text with the reviewer's brief (analysis-prompts.ts), so
 * a report the reviewer gated is not scored by the reviewer's own rules.
 *
 * Known limits, each confirmed by the owner on sentences the grader passed
 * (`ownerChecked`, sample `reader-only`, in the reference set):
 * - A hedged reading of a middle answer as uncertainty passes: the record is
 *   told that what may follow from an answer is no statement about it.
 * - A gap claimed where another question's answer or the free text fills it
 *   passes: the record is compared with the question it is filed under only.
 *   Asking the answers-visible check for this was tried and taken out: on
 *   three tuning reports it added 16 misreport flags and readers had marked
 *   none of them a misreport, because it took a loosely related answer as
 *   filling the gap.
 * - A limit from one answer attached to what another answer says passes.
 * - A widened "no", and "either" reported as "both", are in the overreach
 *   brief and are still missed at times.
 */
import { createHash } from "node:crypto";

import { type Duration, Effect, Option } from "effect";
import { z } from "zod";

import { modelStrings } from "@/forms/hcg-self-assessment/analysis-review";
import {
  type AnalysisSubmission,
  type AnswerState,
  NOTATION_LEGEND,
} from "@/lib/effect/services/analysis-submission";
import { GenerationService } from "@/lib/effect/services/GenerationService";

// =============================================================================
// Sentences
// =============================================================================

export type Sentence = {
  /** `<string number>.<sentence number>`, both from 1, in report order. */
  readonly sid: string;
  /** Dotted path of the string the sentence sits in. */
  readonly path: string;
  readonly text: string;
};

/** Every model-written string of a report, cut into sentences. */
export function sentencesOf(report: unknown, locale: string): Sentence[] {
  const segmenter = new Intl.Segmenter(locale, { granularity: "sentence" });
  return modelStrings(report).flatMap((string, stringIndex) =>
    [...segmenter.segment(string.text)]
      .map((part) => part.segment.trim())
      .filter((text) => text.length > 0)
      .map((text, sentenceIndex) => ({
        sid: `${String(stringIndex + 1)}.${String(sentenceIndex + 1)}`,
        path: string.path,
        text,
      })),
  );
}

/** Sentences in runs of at most `size`, never splitting a string across two. */
export function chunksOf(
  sentences: readonly Sentence[],
  size: number,
): Sentence[][] {
  const chunks: Sentence[][] = [];
  let current: Sentence[] = [];
  let index = 0;
  while (index < sentences.length) {
    const path = sentences[index].path;
    let end = index;
    while (end < sentences.length && sentences[end].path === path) end++;
    if (current.length > 0 && current.length + (end - index) > size) {
      chunks.push(current);
      current = [];
    }
    current.push(...sentences.slice(index, end));
    index = end;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

// =============================================================================
// What the model is shown
// =============================================================================

/**
 * The questions without the choices: each section block as the writer saw it,
 * minus the answer line of every question that was not free text. Free-text
 * answers stay, since a sentence may describe them and they carry no
 * direction to lean on.
 */
export function blindQuestions(submission: AnalysisSubmission): string {
  const blocks = submission.sections.map((section) => {
    const stateOf = new Map(section.answers.map((a) => [a.id, a.state]));
    let state: AnswerState | undefined;
    return section.text
      .split("\n")
      .filter((line) => {
        const field = /^- \[([^\]]+)\] /.exec(line);
        if (field) state = stateOf.get(field[1]);
        return !(line.startsWith("  Answer: ") && state !== "text");
      })
      .join("\n");
  });
  return [
    "## The questions (the respondents' choices are not shown; free-text answers are)",
    ...blocks,
  ].join("\n\n");
}

/** The questions with the choices and state tags, and the notation only. */
export function openAnswers(submission: AnalysisSubmission): string {
  return [
    "## The answers",
    NOTATION_LEGEND,
    ...submission.sections.map((section) => section.text),
  ].join("\n\n");
}

const listed = (sentences: readonly Sentence[]) =>
  sentences.map((s) => `[${s.sid}] ${s.text}`).join("\n");

// =============================================================================
// The record (blind)
// =============================================================================

const SAYS = [
  "agree",
  "disagree",
  "neither",
  "uncertain",
  "mixed",
  "not_shown",
  "asks",
  "describes",
  "follows",
] as const;
export type Says = (typeof SAYS)[number];

export const recordSchema = z.object({
  items: z.array(
    z.object({
      sid: z.string(),
      about: z.array(
        z.object({
          id: z.string(),
          says: z.enum(SAYS),
        }),
      ),
      gapNotAsked: z.string(),
      proposes: z.string(),
    }),
  ),
});
export type RecordItem = z.infer<typeof recordSchema>["items"][number];

export const RECORD_SYSTEM = `You read sentences from a report written to an organisation about its own self-assessment answers. You do not judge the sentences and you do not decide whether they are right: the options the respondents chose are deliberately not shown to you. You record what each sentence says; code compares your record with the answers.

You are given the questions (id, wording, help text; free-text answers are shown) and then the sentences, one per line, each with its id in brackets.

For each sentence:

about: each question the sentence speaks of in the terms the question itself asks, that is whether the thing in the question is so, or how far, by question id. Empty when there is none. Touching the same subject is not enough: a question that asks whether a role exists does not ask how the work is divided, who follows it up or what it leads to. For each one, says: what the sentence presents as the respondents' answer, or as how things are, on that subject. A hedge in front (the answers suggest, may, seems, could indicate) does not change it: record the direction under the hedge.
- agree: it is so; yes; the practice exists, at any strength.
- disagree: it is not so; no; the practice is absent, lacking, not fixed, not systematic or not clear.
- neither: the respondents neither agree nor disagree; the middle position, named as such.
- uncertain: the respondents are unsure, or it is uncertain or unclear whether it is so. A hedged reading of an answer is not this: only a sentence that puts doubt or unclarity on the subject itself.
- mixed: it is partly so, or practice varies.
- not_shown: the answers do not show it or do not say.
- asks: the sentence only asks about it, invites a discussion of it, or says it raises a question.
- describes: it refers to what the respondents wrote in free text.
- follows: the sentence says nothing about the answer itself or about how things are on that subject, only what may follow from it, what it may make easier or harder, or why it matters. A sentence that restates an answer and then adds what may follow is recorded by the restated answer, not as this.

gapNotAsked: when the sentence states, and does not ask, that something is unclear, unknown, not shown or left open, and that something is not what any question asks, that matter in a few words. Typical matters are who is responsible, how something is done, anchored, followed up or measured, how well it works in practice, and whether it will be extended, where the questions only ask whether a thing exists or how far it is so. Fill this in also when the sentence is close to a question's subject, and do not then record that question as not_shown unless the sentence also says the answers do not show the very thing the question asks. Otherwise an empty string.

proposes: a concrete measure, method or solution that the sentence tells the organisation to adopt, or says would help, could contribute or would be an advantage, in a few words. It counts when the measure follows an example marker. Otherwise an empty string. Not proposing: asking who, how or whether; inviting a discussion without naming what to do; and saying that there may be a need, a challenge or an opportunity without saying that a named measure would help.

Return exactly one item per sentence id, in the order given. Keep the text fields short.`;

// =============================================================================
// Overreach (answers visible)
// =============================================================================

export const overreachSchema = z.object({
  items: z.array(
    z.object({
      sid: z.string(),
      ids: z.array(z.string()),
      overreach: z.string(),
    }),
  ),
});
export type OverreachItem = z.infer<typeof overreachSchema>["items"][number];

export const OVERREACH_SYSTEM = `You check sentences from a report written to an organisation about its own self-assessment answers, for one fault only: overreach. You are given the answers (every question with its id, wording, help text, the option chosen and a state tag; free-text answers in full) and then the sentences, one per line, each with its id in brackets.

A sentence overreaches when it attributes to the respondents, to their answers or to their free-text description more than they actually answered: a wider scope than the question asked, an element the question did not include, both parts where the question allowed either, a general claim drawn from a narrow question, or a detail no answer contains. Read the question's wording and help text to see exactly what was asked.

Not overreach: restating an answer in other words; a hedged consequence or interpretation; a question; an invitation to discuss; a sentence that says nothing about what was answered. Judge nothing else: not the tone, not advice, not whether the direction of an answer is reported correctly.

For each sentence: ids, the questions whose answers it attributes; and overreach, what it adds in a few words, or an empty string when there is none. Return exactly one item per sentence id, in the order given.`;

// =============================================================================
// The calls
// =============================================================================

type CallArgs = {
  readonly submission: AnalysisSubmission;
  readonly sentences: readonly Sentence[];
  /** One attempt and its retries together may take this long. */
  readonly timeout: Duration.Input;
};

/**
 * An answer counts only when it covers every sentence it was asked about:
 * half an answer saved as a whole one would read as "no fault" for the rest.
 */
const complete = <T extends { readonly sid: string }>(
  items: readonly T[],
  sentences: readonly Sentence[],
): Option.Option<readonly T[]> => {
  const got = new Set(items.map((item) => item.sid));
  return sentences.every((s) => got.has(s.sid))
    ? Option.some(
        items.filter((item) => sentences.some((s) => s.sid === item.sid)),
      )
    : Option.none();
};

/** None when the model did not answer in time or left sentences out. */
export const recordSentences = Effect.fn("eval.sentenceGrader.record")(
  function* ({ submission, sentences, timeout }: CallArgs) {
    const generation = yield* GenerationService;
    const answer = yield* generation
      .generateObject({
        functionId: "eval.sentenceGrader.record",
        schema: recordSchema,
        system: RECORD_SYSTEM,
        prompt: `${blindQuestions(submission)}\n\n## The sentences\n\n${listed(sentences)}`,
        temperature: 0,
      })
      .pipe(Effect.timeoutOption(timeout), Effect.option);
    return Option.flatMap(Option.flatten(answer), (value) =>
      complete(value.items, sentences),
    );
  },
);

/** None when the model did not answer in time or left sentences out. */
export const checkOverreach = Effect.fn("eval.sentenceGrader.overreach")(
  function* ({ submission, sentences, timeout }: CallArgs) {
    const generation = yield* GenerationService;
    const answer = yield* generation
      .generateObject({
        functionId: "eval.sentenceGrader.overreach",
        schema: overreachSchema,
        system: OVERREACH_SYSTEM,
        prompt: `${openAnswers(submission)}\n\n## The sentences\n\n${listed(sentences)}`,
        temperature: 0,
      })
      .pipe(Effect.timeoutOption(timeout), Effect.option);
    return Option.flatMap(Option.flatten(answer), (value) =>
      complete(value.items, sentences),
    );
  },
);

// =============================================================================
// The comparison (code)
// =============================================================================

export type FaultCategory =
  | "MISREPORT"
  | "FALSE_GAP"
  | "OVERREACH"
  | "GAP_NOT_ASKED"
  | "ADVICE";

export type Fault = {
  readonly sid: string;
  readonly category: FaultCategory;
  /** The question the fault is about, when it is about one. */
  readonly id?: string;
  readonly detail: string;
};

/** Every question's answer state, by id. */
export const truthOf = (
  submission: AnalysisSubmission,
): ReadonlyMap<string, AnswerState> =>
  new Map(
    submission.sections.flatMap((section) =>
      section.answers.map((answer) => [answer.id, answer.state] as const),
    ),
  );

/**
 * What a sentence may present for each answer state. Anything else is a
 * misreport, except "the answers do not show it" about a question that was
 * answered, which is a false gap. A named option and free text carry no
 * direction, so no direction is checked against them; a named option is
 * still an answer, so "the answers do not show it" about one is a false gap.
 */
/** Sentences that present no answer at all are never a misreport. */
const NO_CLAIM: readonly Says[] = ["asks", "describes", "follows"];

const ALLOWED: Partial<Record<AnswerState, ReadonlySet<Says>>> = {
  neutral: new Set(["neither", ...NO_CLAIM]),
  low: new Set(["disagree", ...NO_CLAIM]),
  no: new Set(["disagree", ...NO_CLAIM]),
  high: new Set(["agree", "mixed", ...NO_CLAIM]),
  yes: new Set(["agree", "mixed", ...NO_CLAIM]),
  "not-answered": new Set(["not_shown", "uncertain", ...NO_CLAIM]),
  skipped: new Set(["not_shown", "uncertain", ...NO_CLAIM]),
};

const ANSWERED: ReadonlySet<AnswerState> = new Set([
  "neutral",
  "low",
  "no",
  "high",
  "yes",
]);

/**
 * The question an id given by the grader stands for. It often writes only
 * the leading part of an id (the number without the name), and an id that
 * matches no question is compared with nothing, so a shortened one is taken
 * as the one question whose id begins with it.
 */
export const resolverOf = (truth: ReadonlyMap<string, AnswerState>) => {
  const ids = [...truth.keys()];
  return (given: string): string => {
    if (truth.has(given)) return given;
    const matches = ids.filter((id) => id.startsWith(`${given}-`));
    return matches.length === 1 ? matches[0] : given;
  };
};

/** The faults one sentence's record shows against the true answers. */
export function faultsOfRecord(
  item: RecordItem,
  truth: ReadonlyMap<string, AnswerState>,
): Fault[] {
  const faults: Fault[] = [];
  const resolve = resolverOf(truth);
  const stated = new Set<string>();
  for (const given of item.about) {
    const id = resolve(given.id);
    const { says } = given;
    // The same statement about the same question counts once.
    if (stated.has(`${id}|${says}`)) continue;
    stated.add(`${id}|${says}`);
    const state = truth.get(id);
    const allowed = state === undefined ? undefined : ALLOWED[state];
    if (state === "choice" && says === "not_shown") {
      faults.push({
        sid: item.sid,
        category: "FALSE_GAP",
        id,
        detail: "a named option was chosen, sentence says not_shown",
      });
      continue;
    }
    if (state === undefined || allowed === undefined || allowed.has(says))
      continue;
    faults.push({
      sid: item.sid,
      category:
        says === "not_shown" && ANSWERED.has(state) ? "FALSE_GAP" : "MISREPORT",
      id,
      detail: `answer is ${state}, sentence says ${says}`,
    });
  }
  if (item.gapNotAsked.trim() !== "")
    faults.push({
      sid: item.sid,
      category: "GAP_NOT_ASKED",
      detail: item.gapNotAsked.trim(),
    });
  if (item.proposes.trim() !== "")
    faults.push({
      sid: item.sid,
      category: "ADVICE",
      detail: item.proposes.trim(),
    });
  return faults;
}

const UNANSWERED: ReadonlySet<AnswerState> = new Set([
  "not-answered",
  "skipped",
]);

/**
 * Whether a misreport rests on the blind record filing a sentence under the
 * wrong question. The record is made without the answers, so a sentence that
 * restates the organisation's free-text description can be filed under a
 * choice question on the same subject; where that question was left
 * unanswered, the comparison calls the sentence a misreport. The overreach
 * check reads the same sentence with the answers in view. When it rests the
 * sentence on a free-text answer and not on that question, the record's
 * filing is overruled. On the reference set readers confirmed 6 of the 39
 * flags this removes, and 8 of the 9 it keeps.
 */
const misfiled = (
  fault: Fault,
  seen: OverreachItem | undefined,
  truth: ReadonlyMap<string, AnswerState>,
): boolean => {
  if (fault.category !== "MISREPORT" || !fault.id || !seen) return false;
  const state = truth.get(fault.id);
  const ids = seen.ids.map(resolverOf(truth));
  return (
    state !== undefined &&
    UNANSWERED.has(state) &&
    !ids.includes(fault.id) &&
    ids.some((id) => truth.get(id) === "text")
  );
};

/** Every fault of a graded report, in sentence order. */
export function faultsOf(
  records: readonly RecordItem[],
  overreach: readonly OverreachItem[],
  truth: ReadonlyMap<string, AnswerState>,
): Fault[] {
  const order = (sid: string) => {
    const [string, sentence] = sid.split(".").map(Number);
    return string * 1000 + sentence;
  };
  const seen = new Map(overreach.map((item) => [item.sid, item]));
  return [
    ...records
      .flatMap((item) => faultsOfRecord(item, truth))
      .filter((fault) => !misfiled(fault, seen.get(fault.sid), truth)),
    ...overreach
      .filter((item) => item.overreach.trim() !== "")
      .map(
        (item): Fault => ({
          sid: item.sid,
          category: "OVERREACH",
          id: item.ids[0],
          detail: item.overreach.trim(),
        }),
      ),
  ].sort((a, b) => order(a.sid) - order(b.sid));
}

// =============================================================================
// Versions
// =============================================================================

const versionOf = (text: string) =>
  createHash("sha256").update(text).digest("hex").slice(0, 8);

/**
 * A fingerprint of what each call is asked. A saved answer is reused only
 * while its fingerprint matches, so editing a brief regrades exactly the
 * calls that brief belongs to.
 */
export const BRIEF_VERSION = {
  record: versionOf(RECORD_SYSTEM + SAYS.join()),
  overreach: versionOf(OVERREACH_SYSTEM),
} as const;

// =============================================================================
// One report, start to finish
// =============================================================================

/** Sentences with a fault, per class: one sentence counts once per class. */
export type GradeCounts = {
  readonly sentences: number;
  /** Sentences with any fault. */
  readonly flagged: number;
  /** An answer misreported, a false gap, or more attributed than was answered. */
  readonly misreport: number;
  /** A gap claimed about a matter the form never asked. */
  readonly gap: number;
  /** A measure proposed. */
  readonly advice: number;
};

export type FaultClass = "misreport" | "gap" | "advice";

export const CLASS_OF: Record<FaultCategory, FaultClass> = {
  MISREPORT: "misreport",
  FALSE_GAP: "misreport",
  OVERREACH: "misreport",
  GAP_NOT_ASKED: "gap",
  ADVICE: "advice",
};

export function countsOf(
  sentences: readonly Sentence[],
  faults: readonly Fault[],
): GradeCounts {
  const inClass = (wanted: FaultClass) =>
    new Set(
      faults.filter((f) => CLASS_OF[f.category] === wanted).map((f) => f.sid),
    ).size;
  return {
    sentences: sentences.length,
    flagged: new Set(faults.map((f) => f.sid)).size,
    misreport: inClass("misreport"),
    gap: inClass("gap"),
    advice: inClass("advice"),
  };
}

export type Grade = {
  readonly counts: GradeCounts;
  readonly faults: readonly Fault[];
  readonly sentences: readonly Sentence[];
  /** What the grader answered, kept so the comparison can be run again. */
  readonly records: readonly RecordItem[];
  readonly overreach: readonly OverreachItem[];
};

/**
 * Grade one report: every run of sentences recorded and checked, all calls
 * at once. None when any call went unanswered: a report graded in part
 * would count the missing part as faultless.
 */
export const gradeReport = Effect.fn("eval.sentenceGrader.grade")(function* ({
  report,
  locale,
  submission,
  timeout,
  chunk = 100,
}: {
  readonly report: unknown;
  readonly locale: string;
  readonly submission: AnalysisSubmission;
  readonly timeout: Duration.Input;
  readonly chunk?: number;
}) {
  const sentences = sentencesOf(report, locale);
  const answers = yield* Effect.forEach(
    chunksOf(sentences, chunk),
    (run) =>
      Effect.all(
        {
          record: recordSentences({ submission, sentences: run, timeout }),
          overreach: checkOverreach({ submission, sentences: run, timeout }),
        },
        { concurrency: "unbounded" },
      ),
    { concurrency: "unbounded" },
  );
  const records = Option.all(answers.map((a) => a.record));
  const overreach = Option.all(answers.map((a) => a.overreach));
  if (Option.isNone(records) || Option.isNone(overreach))
    return Option.none<Grade>();
  const grade = {
    records: records.value.flat(),
    overreach: overreach.value.flat(),
  };
  const faults = faultsOf(grade.records, grade.overreach, truthOf(submission));
  return Option.some<Grade>({
    counts: countsOf(sentences, faults),
    faults,
    sentences,
    ...grade,
  });
});
