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

import { type Duration, Effect, Option } from "effect";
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
/** A review reads a few hundred words; one that takes longer than this is queueing, not reading. */
const DEFAULT_REVIEW_TIMEOUT: Duration.DurationInput = "20 seconds";

export const reviewVerdictSchema = z.object({
  items: z
    .array(
      z.object({
        path: z.string().describe("The path exactly as given"),
        verdict: z
          .enum(["pass", "grounding", "register"])
          .describe(
            '"grounding": the string claims something the answers do not support; "register": supported, but it breaks a writing rule; "pass": may be shown as it is',
          ),
        reason: z
          .string()
          .max(300)
          .describe(
            "For grounding and register: one sentence naming the answer or the rule concerned. Empty for pass.",
          ),
      }),
    )
    .describe("Exactly one item per listed path"),
});

// =============================================================================
// Which strings the model wrote
// =============================================================================

/**
 * Report keys whose strings are not the model's prose: code-written
 * observations, principle titles, the id arrays, the category enum and the
 * report's title.
 */
const NOT_PROSE = new Set([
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

/** Every model-written string of a draft, with its dotted path. */
export function modelStrings(draft: unknown): ReviewedString[] {
  const out: ReviewedString[] = [];
  const walk = (value: unknown, path: string) => {
    if (typeof value === "string") {
      if (value.trim().length > 0) out.push({ path, text: value });
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => {
        walk(item, `${path}[${String(index)}]`);
      });
    } else if (value !== null && typeof value === "object") {
      for (const [key, nested] of Object.entries(value)) {
        if (NOT_PROSE.has(key)) continue;
        walk(nested, path ? `${path}.${key}` : key);
      }
    }
  };
  walk(draft, "");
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
 * The review's findings for a draft: one per string the reviewer did not
 * pass, in the shape the repair takes. Never fails; see the module comment.
 */
export const reviewDraft = Effect.fn("hcgSelfAssessment.reviewDraft")(
  function* ({
    draft,
    facts,
    functionId,
    telemetryContext,
    timeout = DEFAULT_REVIEW_TIMEOUT,
  }: ReviewArgs) {
    const strings = modelStrings(draft);
    if (strings.length === 0) return [] as LintFinding[];

    const generation = yield* GenerationService;
    const answer = yield* generation
      .generateObject({
        functionId: `${functionId}.review`,
        telemetryContext,
        schema: reviewVerdictSchema,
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
      return [] as LintFinding[];
    }

    const textAt = new Map(strings.map((s) => [s.path, s.text]));
    const findings: LintFinding[] = [];
    for (const item of answer.value.items) {
      const text = textAt.get(item.path);
      if (text === undefined || item.verdict === "pass") continue;
      const note = asNote(item.reason);
      findings.push(
        item.verdict === "grounding"
          ? {
              category: "grounding",
              term: "unsupported claim",
              excerpt: text,
              path: item.path,
              note,
            }
          : {
              category: "review",
              term: "register",
              excerpt: text,
              path: item.path,
              note,
            },
      );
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
