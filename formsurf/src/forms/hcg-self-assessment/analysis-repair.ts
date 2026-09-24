/**
 * Register repair for generated HCG report sections — string-level rewrites.
 *
 * The fix half of generate → review → fix. The caller hands over the findings
 * of the word-list lint and of the review (analysis-review.ts); only the
 * flagged strings travel to the model, each with what was found in it, and
 * the rewrites are spliced back by path. Nothing that was not flagged leaves
 * this process or can change. One call covers every flagged string of a
 * stage.
 *
 * Phrases with one safe replacement are substituted by code first, so the
 * model's rewrite is spent on the sentences that need judgement. One attempt,
 * within a time budget (20 s by default): the caller reviews the result again
 * and decides what happens next — a regeneration, or dropping the item — so a
 * second attempt here would only add latency (two eval runs had shown it
 * fixing none of nine leftovers). A call that fails or does not answer in
 * time returns the draft as it is, with a warning; a stubborn phrase never
 * fails an analysis.
 */
import "server-only";

import { type Duration, Effect, Option } from "effect";
import { z } from "zod";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import type { TelemetryContext } from "@/lib/observability/ai-telemetry";
import {
  buildRepairSystemPrompt,
  buildRewritePrompt,
  type FlaggedString,
} from "./analysis-prompts";
import type { LintFinding } from "./analysis-review";

const REPAIR_TEMPERATURE = 0.1;
/** A repair call rewrites a handful of strings; one that takes longer than this is queueing, not working. */
const DEFAULT_REPAIR_TIMEOUT: Duration.DurationInput = "20 seconds";

/**
 * Log every rewrite's before and after with the rules it was told to clear.
 * Development only: the strings are the client's report text and never belong
 * in a production log. Set HCG_LOG_REWRITES=true to turn it on.
 */
const logRewrites = () =>
  process.env.NODE_ENV !== "production" &&
  process.env.HCG_LOG_REWRITES === "true";

export type Rewrite = { readonly path: string; readonly text: string };

const rewritesSchema = z.object({
  rewrites: z
    .array(
      z.object({
        path: z.string().describe("The path exactly as given"),
        text: z.string().describe("The rewritten string"),
      }),
    )
    .describe("Exactly one rewrite per listed path"),
});

// =============================================================================
// Paths
// =============================================================================

/** Keys a model-supplied path may never address: they would walk into the prototype chain. */
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * "areaAssessments[0].recommendations[1].title" → ["areaAssessments", 0,
 * "recommendations", 1, "title"]. A path with a forbidden key parses to
 * nothing, so every caller treats it as unknown.
 */
export function parsePath(path: string): Array<string | number> {
  const keys: Array<string | number> = [];
  for (const match of path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
    const key = match[2] !== undefined ? Number(match[2]) : match[1];
    if (typeof key === "string" && FORBIDDEN_KEYS.has(key)) return [];
    keys.push(key);
  }
  return keys;
}

/** What a caught error is safe to log: its tag and message, never its cause. */
const errorLine = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

type Node = Record<string | number, unknown>;

const isNode = (value: unknown): value is Node =>
  value !== null && typeof value === "object";

function parentOf(root: unknown, keys: Array<string | number>): Node | null {
  let node: unknown = root;
  for (const key of keys.slice(0, -1)) {
    if (!isNode(node)) return null;
    node = node[key];
  }
  return isNode(node) ? node : null;
}

function getAtPath(root: unknown, path: string): string | undefined {
  const keys = parsePath(path);
  const parent = parentOf(root, keys);
  const value = parent?.[keys[keys.length - 1]];
  return typeof value === "string" ? value : undefined;
}

/**
 * Returns a copy of `draft` with each rewrite applied at its path. Only
 * existing string leaves are replaced; unknown paths are ignored. The input
 * is never mutated.
 */
export function applyRewrites<T>(draft: T, rewrites: readonly Rewrite[]): T {
  const clone = structuredClone(draft);
  for (const { path, text } of rewrites) {
    const keys = parsePath(path);
    if (keys.length === 0) continue;
    const parent = parentOf(clone, keys);
    const last = keys[keys.length - 1];
    if (parent && typeof parent[last] === "string") {
      parent[last] = text;
    }
  }
  return clone;
}

// =============================================================================
// What still needs the model
// =============================================================================

/**
 * The flagged strings, each with the findings against it. Code decides which
 * strings go back to the model and where the answer is spliced; it never
 * changes a word of one.
 */
function flagged(
  draft: unknown,
  findings: readonly LintFinding[],
): FlaggedString[] {
  const byPath = new Map<string, LintFinding[]>();
  for (const finding of findings) {
    if (!finding.path) continue;
    byPath.set(finding.path, [...(byPath.get(finding.path) ?? []), finding]);
  }
  const strings: FlaggedString[] = [];
  for (const [path, found] of byPath) {
    const text = getAtPath(draft, path);
    if (text === undefined) continue;
    strings.push({ path, text, findings: found });
  }
  return strings;
}

// =============================================================================
// Repair
// =============================================================================

type RepairArgs<T> = {
  /** The generated section, array of sections, or whole report. */
  readonly draft: T;
  /** What the lint and the review found in `draft`; nothing else is touched. */
  readonly findings: readonly LintFinding[];
  /** Report language; selects the register word lists and templates. */
  readonly locale: string;
  /** Trace name of the original generation; the repair is `<functionId>.repair`. */
  readonly functionId: string;
  readonly telemetryContext?: TelemetryContext;
  /** Time budget for the model call; the draft is kept unrepaired when it runs out. */
  readonly timeout?: Duration.DurationInput;
};

export const repairRegister = Effect.fn("hcgSelfAssessment.repairRegister")(
  function* <T>({
    draft,
    findings,
    locale,
    functionId,
    telemetryContext,
    timeout = DEFAULT_REPAIR_TIMEOUT,
  }: RepairArgs<T>) {
    if (findings.length === 0) return draft;

    const strings = flagged(draft, findings);
    if (strings.length === 0) return draft;

    yield* Effect.log(
      `[hcg-analyze] register repair: ${String(strings.length)} string(s) in ${functionId} — ${strings
        .flatMap((s) => s.findings)
        .map((f) => `${f.category} "${f.term}"`)
        .join(", ")}`,
    );

    const generation = yield* GenerationService;
    const answer = yield* generation
      .generateObject({
        functionId: `${functionId}.repair`,
        telemetryContext,
        schema: rewritesSchema,
        system: buildRepairSystemPrompt(locale),
        prompt: buildRewritePrompt({ strings, locale }),
        temperature: REPAIR_TEMPERATURE,
        timeout,
      })
      .pipe(
        Effect.timeoutOption(timeout),
        Effect.catchAll((error) =>
          Effect.logWarning(
            `[hcg-analyze] register repair in ${functionId} failed; draft kept as generated`,
            { error: errorLine(error) },
          ).pipe(Effect.as(Option.none())),
        ),
      );

    if (Option.isNone(answer)) {
      yield* Effect.annotateCurrentSpan("repair.failOpen", true);
      yield* Effect.logWarning(
        `[hcg-analyze] register repair in ${functionId} did not answer within the budget or failed; draft kept as generated`,
      );
      return draft;
    }

    const asked = new Map(strings.map((s) => [s.path, s]));
    const rewrites = answer.value.rewrites.filter((rewrite) =>
      asked.has(rewrite.path),
    );
    const answered = new Set(rewrites.map((rewrite) => rewrite.path));

    // The rewriter's in and out, per string, with the rules it was told to
    // clear — the only way to see why a string still fails the next review.
    if (logRewrites())
      yield* Effect.log(
        `[hcg-analyze] register repair in ${functionId}: ${String(rewrites.length)} of ${String(strings.length)} string(s) rewritten`,
        {
          rewrites: rewrites.map((rewrite) => {
            const flaggedString = asked.get(rewrite.path);
            return {
              path: rewrite.path,
              rules: [
                ...new Set(
                  (flaggedString?.findings ?? []).flatMap((f) => f.rules ?? []),
                ),
              ].join(", "),
              before: flaggedString?.text,
              after: rewrite.text,
            };
          }),
          ...(answered.size < strings.length
            ? {
                unanswered: strings
                  .filter((s) => !answered.has(s.path))
                  .map((s) => s.path),
              }
            : {}),
        },
      );

    return applyRewrites(draft, rewrites);
  },
);
