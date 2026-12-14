/**
 * Review gate for generated HCG report sections.
 *
 * The pipeline is generate → review → fix. This module is the review: one
 * model call per stage reads the model-written strings of a draft against
 * the answers the stage rests on, and returns a verdict per string —
 * `grounding` when the string claims something the answers do not support,
 * `register` when it is supported but breaks the writing rules, `pass`
 * otherwise. A second call beside it reads the same strings sentence by
 * sentence and names the ones that propose a measure (`sentenceKinds`);
 * those strings fail R2 whatever the first call decided. The deterministic
 * word-list lint (analysis-register.ts) runs beside it; both produce
 * `LintFinding`, so one repair call covers both.
 *
 * Code never edits prose here. A finding goes to the string-level repair
 * (analysis-repair.ts); what survives that goes to a regeneration of the
 * stage; what survives that is dropped item by item (`dropFailing`), and a
 * string that cannot be dropped — a principle's summary, the closing
 * paragraph — is kept and logged.
 *
 * A review that does not answer within its budget, or fails, passes the
 * draft with a warning: blocking a report on a slow reviewer is worse than
 * shipping it unreviewed once, and the eval measures how often that happens.
 */
import "server-only";

import { Duration, Effect, Option } from "effect";
import { z } from "zod";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import type { TelemetryContext } from "@/lib/observability/ai-telemetry";
import {
  buildReviewPrompt,
  buildReviewSystemPrompt,
  buildSentenceKindsPrompt,
  buildSentenceKindsSystemPrompt,
  type ReviewedString,
  sentencesOf,
} from "./analysis-prompts";
import { parsePath } from "./analysis-repair";
import { getHcgSectionFields } from "./query-planner";

/**
 * What the review gate reports. These used to live in analysis-register.ts
 * alongside a word-list lint that also produced them; the lint is gone, so the
 * reviewer is the only source and the types live with it.
 */
export type LintCategory =
  /** The string claims something the answers do not support. */
  | "grounding"
  /** Supported, but it breaks one of the client's writing rules. */
  | "review";

export type LintFinding = {
  readonly category: LintCategory;
  /** A short label for the fault. */
  readonly term: string;
  /** Up to ~80 characters around the hit. */
  readonly excerpt: string;
  /** Dotted path within the report. */
  readonly path?: string;
  /** What the rewrite has to respect, when the term alone does not say it. */
  readonly note?: string;
  /**
   * Every rule of the reviewer's brief the string fails — G1–G6, R1–R4 — as
   * the reviewer named them. The rewrite prompt keys its fixes on these; the
   * note is prose for the rewriter to read, the rules are the branches it
   * takes. A string can fail several at once, and one repair has to fix
   * them all: the second review is the last.
   */
  readonly rules?: readonly ReviewRule[];
};

/** The rules of the reviewer's brief; a finding names every one the string fails. */
export const REVIEW_RULES = [
  "G1",
  "G2",
  "G3",
  "G4",
  "G5",
  "G6",
  "R1",
  "R2",
  "R3",
  "R4",
  "none",
] as const;
export type ReviewRule = (typeof REVIEW_RULES)[number];

/**
 * What one sentence of a string does, as the sentence reader names it. Two
 * kinds are what R2 forbids: a `measure` stated, and an `example` of how
 * added to a question. They are separate kinds because one kind for both
 * lost the second: a sentence that invites a discussion and then names a
 * way was an invitation.
 */
export const SENTENCE_KINDS = [
  "answer",
  "reading",
  "question",
  "invitation",
  "example",
  "measure",
  "other",
] as const;
export type SentenceKind = (typeof SENTENCE_KINDS)[number];

const PROPOSING: readonly SentenceKind[] = ["measure", "example"];

import type { HCGAnalysisReport } from "./report-schema";

const REVIEW_TEMPERATURE = 0;

/**
 * The time a review may take, by how much it has to write. Each verdict now
 * carries the answer checked and a reason before the verdict, so the output
 * grows with the number of strings: a principle (four or five strings) is
 * done in seconds, the collected points (two dozen) took longer than the
 * flat 20 s this used to be and failed open on every run — that stage
 * shipped unreviewed. Twenty seconds to start reading, a second and a half
 * per string to write, never more than the eval's whole-report budget. A
 * ceiling, not a cost: a fast answer returns when it returns.
 */
export const reviewBudget = (strings: number): Duration.Duration =>
  Duration.min(Duration.millis(20_000 + 1_500 * strings), Duration.seconds(90));

/**
 * The verdict for one string.
 *
 * Field order is the point, not decoration. Mistral is called with
 * `structuredOutputs` and `strictJsonSchema`, so the object is emitted in
 * schema order under constrained decoding: whatever comes before `verdict` is
 * the only thinking the model gets to do before it commits — whatever the
 * model does internally, none of it reaches a constrained output ahead of the
 * field that carries it. `verdict` used to come first, which asked it to decide and
 * then justify — while the brief asks it, per string, to find the question the
 * sentence is about, read its wording and compare the direction.
 *
 * So the work the brief describes is now emitted as fields, in the order it
 * has to happen:
 *
 * - `judgedAgainst` — the answer it actually checked, and that answer's state
 *   as it read it out of the submission. Not an echo even when the id came
 *   from `basedOn`: the state has to be resolved from the answers, and we know
 *   every true state, so a misread is countable without a grader.
 * - `reason`, then the `rules` it fails, then `verdict` last.
 */
const verdictItemSchema = z.object({
  path: z.string().describe("The path exactly as given"),
  judgedAgainst: z
    .object({
      id: z
        .string()
        .max(120)
        .describe(
          "The id of the answer this verdict turns on. Empty if the verdict turns on no single answer.",
        ),
      // A closed set, not free text: an untagged answer's label runs to
      // 150 characters, and a string cap the model overran rejected the
      // whole verdict object and failed the stage open.
      state: z
        .enum([
          "yes",
          "no",
          "low",
          "neutral",
          "high",
          "skipped",
          "not answered",
          "option",
          "text",
          "none",
        ])
        .describe(
          'That answer\'s state tag as given in the submission. "option" for a named option shown without a tag, "text" for the respondents\' own words, "none" when there is no id.',
        ),
    })
    .describe("The answer checked, before deciding anything"),
  reason: z
    .string()
    .max(300)
    .describe(
      "One sentence naming the answer or the rule concerned, and why it does or does not fit the string. Written before the rules and the verdict.",
    ),
  // The rules as data, so the repair takes every branch the reviewer chose
  // instead of matching the reason's prose against a list of phrasings.
  // After the reason: named first, a rule was a commitment the reason then
  // had to defend.
  rules: z
    .array(z.enum(REVIEW_RULES))
    .min(1)
    .max(4)
    .describe(
      'Every rule of the brief the string fails — "G1" to "G6", "R1" to "R4" — or ["none"] for a pass.',
    ),
  verdict: z
    .enum(["pass", "grounding", "register"])
    .describe(
      '"grounding": the string claims something the answers do not support; "register": supported, but it breaks a writing rule; "pass": may be shown as it is',
    ),
});

export const reviewVerdictSchema = z.object({
  items: z
    .array(verdictItemSchema)
    .describe("Exactly one item per listed path"),
});

/** One reviewed string as the model answered, passes included. */
export type ReviewedVerdict = {
  readonly path: string;
  readonly judgedAgainst: { readonly id: string; readonly state: string };
  /**
   * What each sentence of the string does, in order, as the sentence reader
   * answered. Absent where it gave none, and in verdicts saved before it
   * existed.
   */
  readonly sentences?: readonly SentenceKind[];
  readonly rules: readonly ReviewRule[];
  readonly reason: string;
  readonly verdict: "pass" | "grounding" | "register";
};

// =============================================================================
// Which strings the model wrote
// =============================================================================

/**
 * Report keys whose strings are not the model's prose: code-written
 * observations, principle titles, the id arrays, the category enum and the
 * report's title. Not graded — nobody reviews the register of an id array.
 */
const NOT_GRADED = new Set([
  "keyObservations",
  "areaName",
  "basedOn",
  "relatedAreas",
  "category",
  "projectName",
  "practiceLevel",
  "riskLevel",
  "overallLevel",
]);

/**
 * Keys that are not graded but are still evidence about the strings beside
 * them. `basedOn` is the writer's own declaration of which questions a
 * statement rests on: without it the reviewer has to infer, from the prose,
 * which of two dozen questions a sentence is about before it can check
 * anything against the answers — the same inference the deleted lexical
 * matcher did by stem overlap. Not graded, but shown.
 */
const ANCHOR_KEY = "basedOn";

/** The form's question ids: the only thing an anchor may name. */
const KNOWN_IDS: ReadonlySet<string> = new Set(
  Object.values(getHcgSectionFields()).flat(),
);

/**
 * The ids an object declares its strings rest on, if it declares any. The
 * ids are model-written and go into the review prompt outside the string
 * markers, so only the form's own question ids pass; a label, a stray
 * comment or anything else the writer put there is dropped, and an object
 * left with nothing declares nothing.
 */
const anchorOf = (value: object): readonly string[] | undefined => {
  const declared = (value as Record<string, unknown>)[ANCHOR_KEY];
  if (!Array.isArray(declared)) return undefined;
  const ids = declared.filter(
    (id): id is string => typeof id === "string" && KNOWN_IDS.has(id),
  );
  return ids.length > 0 ? ids : undefined;
};

/**
 * Every model-written string of a draft, with its dotted path and the
 * questions its nearest enclosing item says it rests on.
 */
export function modelStrings(draft: unknown): ReviewedString[] {
  const out: ReviewedString[] = [];
  const walk = (
    value: unknown,
    path: string,
    basedOn: readonly string[] | undefined,
  ) => {
    if (typeof value === "string") {
      if (value.trim().length > 0) out.push({ path, text: value, basedOn });
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => {
        walk(item, `${path}[${String(index)}]`, basedOn);
      });
    } else if (value !== null && typeof value === "object") {
      // The nearest enclosing declaration wins: a discussion point's own ids
      // describe it better than its principle's do.
      const inherited = anchorOf(value) ?? basedOn;
      for (const [key, nested] of Object.entries(value)) {
        if (NOT_GRADED.has(key)) continue;
        // A principle's `basedOn` lists the questions that were answered,
        // and its summary may say what the others leave open. Anchor
        // the summary to that list and a correct "framgår inte om X" about a
        // blank X reads as a sentence about an undeclared question. The
        // summary rests on the whole principle; it carries no anchor.
        walk(
          nested,
          path ? `${path}.${key}` : key,
          key === "summary" ? undefined : inherited,
        );
      }
    }
  };
  walk(draft, "", undefined);
  return out;
}

// =============================================================================
// The review call
// =============================================================================

type ReviewArgs = {
  /** The generated section, array of sections, or whole report. */
  readonly draft: unknown;
  /** The answers this draft rests on, as the generator saw them. */
  readonly facts: string;
  /** Trace name of the original generation; the review is `<functionId>.review`. */
  readonly functionId: string;
  /** The report language: the brief quotes its example phrases in it. */
  readonly locale: string;
  readonly telemetryContext?: TelemetryContext;
  /** Time budget for the model call; the draft passes with a warning when it runs out. */
  readonly timeout?: Duration.Input;
};

/**
 * A reviewer's reason as it may re-enter a prompt: one line, no heading or
 * code markers, bounded. The reason is model-written about user-written text,
 * so it is data in the next prompt, never structure. The bound leaves room
 * for a quoted sentence of the string ahead of the reason (`heldToSentences`).
 */
const asNote = (reason: string): string =>
  reason
    .replace(/[\r\n]+/g, " ")
    .replace(/[#`<>]/g, "")
    .trim()
    .slice(0, 600);

/** What a caught error is safe to log: its tag and message, never its cause. */
const errorLine = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

// =============================================================================
// The sentence reader
// =============================================================================

const sentenceKindsSchema = z.object({
  items: z
    .array(
      z.object({
        path: z.string().describe("The path exactly as given"),
        sentences: z
          .array(z.enum(SENTENCE_KINDS))
          .min(1)
          .max(12)
          .describe(
            "As many kinds as the string has sentences — the number given with it — in order",
          ),
      }),
    )
    .describe("Exactly one item per listed path"),
});

/**
 * What each sentence of each model-written string does, by path: a second
 * model call beside the review, on the same strings and answers.
 *
 * It is its own call because the reviewer cannot hold both jobs. Asked for
 * the kinds inside its verdict, it failed four advice strings in five on
 * the reference drafts where it had failed one in seven — and one misreport
 * in three where it had failed two in five, one gap in three where it had
 * failed more than half. So the reviewer's brief stays as it was, and this call
 * only reads sentences.
 *
 * Never fails: no answer is `Option.none`, and the review goes on without
 * it.
 */
export const sentenceKinds = Effect.fn("hcgSelfAssessment.sentenceKinds")(
  function* ({
    draft,
    facts,
    functionId,
    locale,
    telemetryContext,
    timeout: givenTimeout,
  }: ReviewArgs) {
    const kinds = new Map<string, readonly SentenceKind[]>();
    const strings = modelStrings(draft);
    if (strings.length === 0) return Option.some(kinds);
    const timeout = givenTimeout ?? reviewBudget(strings.length);

    const generation = yield* GenerationService;
    const answer = yield* generation
      .generateObject({
        functionId: `${functionId}.sentences`,
        telemetryContext,
        schema: sentenceKindsSchema,
        system: buildSentenceKindsSystemPrompt(locale),
        prompt: buildSentenceKindsPrompt({ facts, locale, strings }),
        temperature: REVIEW_TEMPERATURE,
        timeout,
      })
      .pipe(
        Effect.timeoutOption(timeout),
        Effect.catch((error) =>
          Effect.logWarning(
            `[hcg-analyze] sentence reading of ${functionId} failed; measures in the draft go unchecked`,
            { error: errorLine(error) },
          ).pipe(Effect.as(Option.none())),
        ),
      );

    if (Option.isNone(answer)) {
      yield* Effect.annotateCurrentSpan("sentences.failOpen", true);
      yield* Effect.logWarning(
        `[hcg-analyze] sentence reading of ${functionId} did not answer within the budget or failed; measures in the draft go unchecked`,
      );
      return Option.none<typeof kinds>();
    }

    const known = new Set(strings.map((s) => s.path));
    for (const item of answer.value.items) {
      if (known.has(item.path) && Array.isArray(item.sentences))
        kinds.set(item.path, item.sentences);
    }
    return Option.some(kinds);
  },
);

/**
 * A sentence as the note quotes it: enough of it for the repair to find,
 * and short enough that the reviewer's whole reason (300 characters at most)
 * still fits behind it inside the note's bound.
 */
const QUOTED_SENTENCE_MAX = 240;
const quoted = (sentence: string): string =>
  sentence.length > QUOTED_SENTENCE_MAX
    ? `${sentence.slice(0, QUOTED_SENTENCE_MAX)}…`
    : sentence;

/**
 * A verdict held to what the sentence reader found: a string with a
 * sentence that proposes a measure fails R2, whatever the reviewer decided.
 * The reviewer's own findings stand as they are — a grounding verdict stays
 * grounding and gains the rule.
 */
export function heldToSentences(
  verdict: ReviewedVerdict,
  kinds: readonly SentenceKind[] | undefined,
  text: string,
  locale: string,
): ReviewedVerdict {
  if (kinds === undefined) return verdict;
  const at = kinds.findIndex((kind) => PROPOSING.includes(kind));
  const rules = verdict.rules ?? [];
  if (at === -1 || rules.includes("R2"))
    return { ...verdict, sentences: kinds };
  // The sentence is named for the repair only where the reader gave as many
  // kinds as it was told there are sentences; otherwise its position is a
  // guess.
  const sentences = sentencesOf(text, locale);
  const where =
    sentences.length === kinds.length
      ? `: "${quoted(sentences[at] ?? "")}"`
      : ".";
  return {
    ...verdict,
    sentences: kinds,
    rules: [...rules.filter((rule) => rule !== "none"), "R2"],
    // First, so the repair reads which sentence before it reads why.
    reason: `It proposes a measure${where} ${verdict.reason}`.trim(),
    verdict: verdict.verdict === "pass" ? "register" : verdict.verdict,
  };
}

/** A string the reviewer returned no verdict for: passed, until held to its sentences. */
const unjudged = (path: string): ReviewedVerdict => ({
  path,
  judgedAgainst: { id: "", state: "none" },
  rules: ["none"],
  reason: "",
  verdict: "pass",
});

/**
 * What a review came to: the verdicts, and which of its two calls answered.
 * The verdicts alone do not say: a review that failed can still return the
 * measures the sentence reader found.
 */
export type ReviewOutcome = {
  readonly verdicts: readonly ReviewedVerdict[];
  /** The review call answered within its budget. */
  readonly reviewed: boolean;
  /** The sentence reading answered within its budget. */
  readonly read: boolean;
};

/**
 * Every verdict the reviewer returned, passes included, with the answer it
 * says it checked, each held to what the sentence reader found in the same
 * string. The gate only needs the failures, but a pass is where a miss
 * lives — so measurement reads this and `reviewDraft` narrows it. Never
 * fails: no verdicts is "nothing to say", same as a fail-open.
 */
// The span keeps the name it had when this returned the verdicts alone.
export const reviewOutcome = Effect.fn("hcgSelfAssessment.reviewVerdicts")(
  function* ({
    draft,
    facts,
    functionId,
    locale,
    telemetryContext,
    timeout: givenTimeout,
  }: ReviewArgs) {
    const strings = modelStrings(draft);
    if (strings.length === 0)
      return { verdicts: [], reviewed: true, read: true } as ReviewOutcome;
    const timeout = givenTimeout ?? reviewBudget(strings.length);

    const generation = yield* GenerationService;
    const review = generation
      .generateObject({
        functionId: `${functionId}.review`,
        telemetryContext,
        schema: reviewVerdictSchema,
        system: buildReviewSystemPrompt(locale),
        prompt: buildReviewPrompt({ facts, strings }),
        temperature: REVIEW_TEMPERATURE,
        timeout,
      })
      .pipe(
        Effect.timeoutOption(timeout),
        Effect.catch((error) =>
          Effect.logWarning(
            `[hcg-analyze] review of ${functionId} failed; draft passes unreviewed`,
            { error: errorLine(error) },
          ).pipe(Effect.as(Option.none())),
        ),
      );
    // Side by side: the sentence reader adds a call, not a wait.
    const [answer, reading] = yield* Effect.all(
      [
        review,
        sentenceKinds({
          draft,
          facts,
          functionId,
          locale,
          telemetryContext,
          timeout,
        }),
      ],
      { concurrency: 2 },
    );

    if (Option.isNone(answer)) {
      // Fail open, but never silently: the span carries it for traceability.
      yield* Effect.annotateCurrentSpan("review.failOpen", true);
      yield* Effect.logWarning(
        `[hcg-analyze] review of ${functionId} did not answer within the budget or failed; draft passes unreviewed`,
      );
    }

    // The reviewer's verdicts in its order, then the strings it gave none
    // for — all of them when it did not answer — so a measure the sentence
    // reader found is not lost with the review.
    const kinds = Option.getOrElse(
      reading,
      () => new Map<string, readonly SentenceKind[]>(),
    );
    const textAt = new Map(strings.map((s) => [s.path, s.text]));
    const judged = Option.isSome(answer)
      ? (answer.value.items as ReviewedVerdict[]).filter((item) =>
          textAt.has(item.path),
        )
      : [];
    const seen = new Set(judged.map((item) => item.path));
    const rest = strings
      .filter((s) => !seen.has(s.path) && kinds.has(s.path))
      .map((s) => unjudged(s.path));
    const verdicts = [...judged, ...rest]
      .map((item) =>
        heldToSentences(
          item,
          kinds.get(item.path),
          textAt.get(item.path) ?? "",
          locale,
        ),
      )
      .filter((item) => seen.has(item.path) || item.verdict !== "pass");
    return {
      verdicts,
      reviewed: Option.isSome(answer),
      read: Option.isSome(reading),
    } as ReviewOutcome;
  },
);

/** The verdicts of `reviewOutcome`, for callers that do not ask which call answered. */
export const reviewVerdicts = (args: ReviewArgs) =>
  reviewOutcome(args).pipe(Effect.map((outcome) => outcome.verdicts));

/**
 * The review's findings for a draft: one per string the reviewer did not
 * pass, in the shape the repair takes. Never fails; see the module comment.
 */
export const reviewDraft = Effect.fn("hcgSelfAssessment.reviewDraft")(
  function* (args: ReviewArgs) {
    const verdicts = yield* reviewVerdicts(args);
    if (verdicts.length === 0) return [] as LintFinding[];

    const textAt = new Map(
      modelStrings(args.draft).map((s) => [s.path, s.text]),
    );
    const findings: LintFinding[] = [];
    for (const item of verdicts) {
      const text = textAt.get(item.path);
      if (text === undefined || item.verdict === "pass") continue;
      findings.push({
        category: item.verdict === "grounding" ? "grounding" : "review",
        term: item.verdict === "grounding" ? "unsupported claim" : "register",
        excerpt: text,
        path: item.path,
        note: asNote(item.reason),
        ...(() => {
          const rules = (item.rules ?? []).filter((r) => r !== "none");
          return rules.length > 0 ? { rules } : {};
        })(),
      });
    }
    return findings;
  },
);

/**
 * The whole report reviewed against the whole submission, for the evals: a
 * measurement of what survived the pipeline, not a gate.
 */
export const reviewReport = (report: unknown, input: AnalysisInput) =>
  reviewDraft({
    draft: report,
    facts: input.submission?.prompt ?? input.prompt,
    functionId: "hcgSelfAssessment.report",
    locale: input.locale,
    timeout: "90 seconds",
  });

export const isGrounding = (finding: LintFinding): boolean =>
  finding.category === "grounding";

/** The reasons of the findings, one line each, for a regeneration prompt. */
export function reasonsOf(findings: readonly LintFinding[]): string[] {
  return [
    ...new Set(
      findings.map((f) => `${f.path ?? "?"}: ${f.note ?? f.term}`.trim()),
    ),
  ];
}

// =============================================================================
// Fail closed
// =============================================================================

/** Arrays whose items may be dropped: a point, a strength, an open question. */
const DROPPABLE = new Set([
  "recommendations",
  "keyStrengths",
  "keyGaps",
  "actions",
]);

const formatPath = (keys: ReadonlyArray<string | number>): string =>
  keys.reduce<string>(
    (out, key) =>
      typeof key === "number"
        ? `${out}[${String(key)}]`
        : out
          ? `${out}.${key}`
          : key,
    "",
  );

export type Dropped<T> = {
  readonly draft: T;
  /** Item paths removed from the draft. */
  readonly dropped: readonly string[];
  /** Finding paths that belong to no droppable item and were left as they are. */
  readonly kept: readonly string[];
};

/**
 * The draft without the items the findings point into. A finding inside a
 * discussion point, a strength or an open question drops that whole item;
 * a finding in a string that is not part of such an item — a principle's
 * summary, the closing paragraph — cannot be dropped and is reported in
 * `kept`. The input is never mutated.
 */
export function dropFailing<T>(
  draft: T,
  findings: readonly LintFinding[],
): Dropped<T> {
  const targets = new Map<string, Array<string | number>>();
  const kept: string[] = [];
  for (const finding of findings) {
    if (!finding.path) continue;
    const keys = parsePath(finding.path);
    let cut = -1;
    for (let i = keys.length - 1; i >= 1; i--) {
      const parent = keys[i - 1];
      if (
        typeof keys[i] === "number" &&
        typeof parent === "string" &&
        DROPPABLE.has(parent)
      ) {
        cut = i;
        break;
      }
    }
    if (cut < 0) {
      kept.push(finding.path);
      continue;
    }
    const item = keys.slice(0, cut + 1);
    targets.set(formatPath(item), item);
  }
  if (targets.size === 0) return { draft, dropped: [], kept };

  const clone = structuredClone(draft);
  // Deepest first, and within one array the highest index first, so an
  // earlier splice never shifts a later target.
  const items = [...targets.values()].sort(
    (a, b) =>
      b.length - a.length ||
      (b[b.length - 1] as number) - (a[a.length - 1] as number),
  );
  const dropped: string[] = [];
  for (const item of items) {
    let parent: unknown = clone;
    for (const key of item.slice(0, -1)) {
      parent =
        parent !== null && typeof parent === "object"
          ? (parent as Record<string | number, unknown>)[key]
          : undefined;
    }
    const index = item[item.length - 1] as number;
    if (Array.isArray(parent) && index < parent.length) {
      parent.splice(index, 1);
      dropped.push(formatPath(item));
    }
  }
  return { draft: clone, dropped, kept };
}

// =============================================================================
// Nothing printed twice
// =============================================================================

/** A sentence long enough that printing it twice is a copy, not a coincidence. */
const COPY_MIN_CHARS = 60;

/** The sentences of `text` that count as copies when printed twice, normalised. */
const sentenceKeys = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) =>
      sentence
        .toLowerCase()
        .replace(/[\s.,;:!?”“"]+/g, " ")
        .trim(),
    )
    .filter((key) => key.length >= COPY_MIN_CHARS);

/**
 * The report without items that repeat a sentence already printed. The
 * strengths, the open questions, the per-principle points and the collected
 * points are asked for in new words each; the model copies anyway, and
 * readers notice. Texts that cannot be dropped — the closing paragraph, the
 * principle summaries — are what the rest is checked against, then each
 * droppable item in reading order keeps its first occurrence. A collected
 * point is a digest and may repeat a question as its title; only its
 * description is checked. Code never rewrites a sentence here: an item goes
 * whole or stays whole.
 */
export function dropRepeats(report: HCGAnalysisReport): {
  readonly report: HCGAnalysisReport;
  readonly dropped: readonly string[];
} {
  const printed = new Set<string>();
  const remember = (text: string) => {
    for (const key of sentenceKeys(text)) printed.add(key);
  };
  const keep = (path: string, ...texts: string[]): boolean => {
    const keys = texts.flatMap(sentenceKeys);
    if (keys.some((key) => printed.has(key))) {
      dropped.push(path);
      return false;
    }
    for (const key of keys) printed.add(key);
    return true;
  };
  const dropped: string[] = [];

  remember(report.assessmentSummary.overallRecommendation);
  for (const area of report.areaAssessments) remember(area.summary);

  const keyStrengths = report.assessmentSummary.keyStrengths.filter((text, i) =>
    keep(`assessmentSummary.keyStrengths[${String(i)}]`, text),
  );
  const keyGaps = report.assessmentSummary.keyGaps.filter((text, i) =>
    keep(`assessmentSummary.keyGaps[${String(i)}]`, text),
  );
  const areaAssessments = report.areaAssessments.map((area, a) => ({
    ...area,
    recommendations: area.recommendations.filter((point, p) =>
      keep(
        `areaAssessments[${String(a)}].recommendations[${String(p)}]`,
        point.title,
        point.description,
      ),
    ),
  }));
  const implementationRecommendations =
    report.implementationRecommendations.map((category, c) => ({
      ...category,
      actions: category.actions.filter((action, i) =>
        keep(
          `implementationRecommendations[${String(c)}].actions[${String(i)}]`,
          action.description,
        ),
      ),
    }));

  return {
    report: {
      ...report,
      assessmentSummary: { ...report.assessmentSummary, keyStrengths, keyGaps },
      areaAssessments,
      implementationRecommendations,
    },
    dropped,
  };
}
