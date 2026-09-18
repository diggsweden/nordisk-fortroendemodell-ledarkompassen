/**
 * Review gate for generated HCG report sections.
 *
 * The pipeline is generate → review → fix. This module is the review: one
 * model call per stage reads the model-written strings of a draft against
 * the answers the stage rests on, and returns a verdict per string —
 * `grounding` when the string claims something the answers do not support,
 * `register` when it is supported but breaks the writing rules, `pass`
 * otherwise. The deterministic word-list lint (analysis-register.ts) runs
 * beside it; both produce `LintFinding`, so one repair call covers both.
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
  type ReviewedString,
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
};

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
 * - `about` (only when the writer's ids are withheld) — which question the
 *   reviewer believes the sentence is about. With the ids shown this would
 *   only echo them back, so it is left out of that schema.
 * - `judgedAgainst` — the answer it actually checked, and that answer's state
 *   as it read it out of the submission. Not an echo even when the id came
 *   from `basedOn`: the state has to be resolved from the answers, and we know
 *   every true state, so a misread is countable without a grader.
 * - `reason`, then `verdict` last.
 */
const verdictItemSchema = (withAbout: boolean) =>
  z.object({
    path: z.string().describe("The path exactly as given"),
    ...(withAbout
      ? {
          about: z
            .string()
            .max(120)
            .describe(
              "The id of the question this string is about, judged from the text alone. Empty if no question covers it.",
            ),
        }
      : {}),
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
        "One sentence naming the answer or the rule concerned, and why it does or does not fit the string. Written before the verdict.",
      ),
    verdict: z
      .enum(["pass", "grounding", "register"])
      .describe(
        '"grounding": the string claims something the answers do not support; "register": supported, but it breaks a writing rule; "pass": may be shown as it is',
      ),
  });

export const reviewVerdictSchema = z.object({
  items: z
    .array(verdictItemSchema(false))
    .describe("Exactly one item per listed path"),
});

/** The same, with the mislocation probe, for reviews that withhold the ids. */
export const reviewVerdictSchemaWithAbout = z.object({
  items: z
    .array(verdictItemSchema(true))
    .describe("Exactly one item per listed path"),
});

/** One reviewed string as the model answered, passes included. */
export type ReviewedVerdict = {
  readonly path: string;
  readonly about?: string;
  readonly judgedAgainst: { readonly id: string; readonly state: string };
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
        // and its summary is asked to say what the others leave open. Anchor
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
  readonly telemetryContext?: TelemetryContext;
  /** Time budget for the model call; the draft passes with a warning when it runs out. */
  readonly timeout?: Duration.DurationInput;
  /**
   * Whether each string carries the `basedOn` ids its item declared. Default
   * on; `false` is the measurement arm (`HCG_REVIEW_ANCHORS=off`), where the
   * reviewer must infer which question every sentence is about.
   */
  readonly anchors?: boolean;
};

/**
 * A reviewer's reason as it may re-enter a prompt: one line, no heading or
 * code markers, bounded. The reason is model-written about user-written text,
 * so it is data in the next prompt, never structure.
 */
const asNote = (reason: string): string =>
  reason
    .replace(/[\r\n]+/g, " ")
    .replace(/[#`<>]/g, "")
    .trim()
    .slice(0, 300);

/** What a caught error is safe to log: its tag and message, never its cause. */
const errorLine = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

/**
 * Every verdict the reviewer returned, passes included, with the answer it
 * says it checked. The gate only needs the failures, but a pass is where a
 * miss lives — so measurement reads this and `reviewDraft` narrows it.
 * Never fails: an empty array is "nothing to say", same as a fail-open.
 */
export const reviewVerdicts = Effect.fn("hcgSelfAssessment.reviewVerdicts")(
  function* ({
    draft,
    facts,
    functionId,
    telemetryContext,
    timeout: givenTimeout,
    anchors = true,
  }: ReviewArgs) {
    const found = modelStrings(draft);
    // The measurement arm: the same strings with the writer's declarations
    // withheld, so the reviewer has to infer what each sentence is about.
    const strings = anchors
      ? found
      : found.map(({ path, text }) => ({ path, text }));
    if (strings.length === 0) return [] as ReviewedVerdict[];
    const timeout = givenTimeout ?? reviewBudget(strings.length);

    const generation = yield* GenerationService;
    const answer = yield* generation
      .generateObject({
        functionId: `${functionId}.review`,
        telemetryContext,
        // With the ids withheld the reviewer is also asked what it thinks each
        // string is about, which is the measurement of how often it mislocates.
        schema: anchors ? reviewVerdictSchema : reviewVerdictSchemaWithAbout,
        system: buildReviewSystemPrompt(),
        prompt: buildReviewPrompt({ facts, strings }),
        temperature: REVIEW_TEMPERATURE,
        timeout,
      })
      .pipe(
        Effect.timeoutOption(timeout),
        Effect.catchAll((error) =>
          Effect.logWarning(
            `[hcg-analyze] review of ${functionId} failed; draft passes unreviewed`,
            { error: errorLine(error) },
          ).pipe(Effect.as(Option.none())),
        ),
      );

    if (Option.isNone(answer)) {
      // Fail open, but never silently: the span carries it for traceability.
      yield* Effect.annotateCurrentSpan("review.failOpen", true);
      yield* Effect.logWarning(
        `[hcg-analyze] review of ${functionId} did not answer within the budget or failed; draft passes unreviewed`,
      );
      return [] as ReviewedVerdict[];
    }

    const known = new Set(strings.map((s) => s.path));
    return answer.value.items.filter((item) =>
      known.has(item.path),
    ) as ReviewedVerdict[];
  },
);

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
