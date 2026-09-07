/**
 * Register repair for generated HCG report sections — string-level incisions.
 *
 * The register (analysis-register.ts) is enforced twice: the prompt asks for
 * it, and this pass checks the result. The generated object is linted; the
 * flagged strings, and only those, are sent to the model with their findings,
 * and the rewrites are spliced back by path. Nothing that was not flagged
 * leaves this process or can change. One call covers every flagged string in
 * the object, so the eight principle assessments are repaired together after
 * they are generated, and the synthesis once after that.
 *
 * The caller may add its own findings through `check` — the grounding check
 * in analysis-grounding.ts, which knows the answers' states — and they travel
 * with the register findings, note included.
 *
 * One attempt, within a time budget (20 s by default). A violation that
 * survives it, or a model that does not answer in time, is logged and the
 * draft kept as it is, so a stubborn phrase costs one small call, never a
 * failed analysis and never the analysis's latency target. (Two runs of the tone
 * eval showed a second attempt fixing none of nine leftovers while adding ten
 * to thirty seconds per stage; the rewrite prompt does the work instead.)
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
import {
  applyLiteralFixes,
  type LintFinding,
  lintReport,
} from "./analysis-register";

const REPAIR_TEMPERATURE = 0.1;
/**
 * Two attempts. The second is only ever asked about the strings the first
 * left flagged, so it costs one small call and only when something failed —
 * and an eval run showed the writer leaving a single banned word behind in one
 * report of four, which one more attempt can settle.
 */
const MAX_REPAIR_ATTEMPTS = 2;
/** A repair call is one or two sentences; one that takes longer than this is queueing, not working. */
const DEFAULT_REPAIR_TIMEOUT: Duration.DurationInput = "20 seconds";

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

/** "areaAssessments[0].recommendations[1].title" → ["areaAssessments", 0, "recommendations", 1, "title"] */
function parsePath(path: string): Array<string | number> {
  const keys: Array<string | number> = [];
  for (const match of path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
    keys.push(match[2] !== undefined ? Number(match[2]) : match[1]);
  }
  return keys;
}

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

/** Group the lint findings by path into the strings to rewrite. */
function flaggedStrings(
  draft: unknown,
  findings: readonly LintFinding[],
): FlaggedString[] {
  const byPath = new Map<string, LintFinding[]>();
  for (const finding of findings) {
    if (!finding.path) continue;
    byPath.set(finding.path, [...(byPath.get(finding.path) ?? []), finding]);
  }
  return [...byPath.entries()].map(([path, found]) => ({
    path,
    text: getAtPath(draft, path) ?? "",
    findings: found,
  }));
}

// =============================================================================
// Repair
// =============================================================================

type RepairArgs<T> = {
  /** The generated section, array of sections, or whole report. */
  readonly draft: T;
  /** Report language; selects the register word lists and templates. */
  readonly locale: string;
  /** Trace name of the original generation; the repair is `<functionId>.repair`. */
  readonly functionId: string;
  readonly telemetryContext?: TelemetryContext;
  /** Extra findings computed from the current draft, merged with the register lint. */
  readonly check?: (draft: T) => readonly LintFinding[];
  /** Time budget for the model call; the draft is kept unrepaired when it runs out. */
  readonly timeout?: Duration.DurationInput;
};

export const repairRegister = Effect.fn("hcgSelfAssessment.repairRegister")(
  function* <T>({
    draft,
    locale,
    functionId,
    telemetryContext,
    check,
    timeout = DEFAULT_REPAIR_TIMEOUT,
  }: RepairArgs<T>) {
    const findingsIn = (value: T): LintFinding[] => [
      ...lintReport(value, locale),
      ...(check?.(value) ?? []),
    ];

    let current = draft;
    let findings = findingsIn(current);
    if (findings.length === 0) return current;

    // What code can settle without a model: a banned phrase with one safe
    // replacement. Doing it here keeps the model's one rewrite for the
    // sentences that need judgement, and stops it from trading one finding
    // for another across attempts.
    const literal = flaggedStrings(current, findings)
      .map(({ path, text }) => ({
        path,
        text: applyLiteralFixes(text, locale),
      }))
      .filter((rewrite) => rewrite.text !== getAtPath(current, rewrite.path));
    if (literal.length > 0) {
      current = applyRewrites(current, literal);
      findings = findingsIn(current);
      if (findings.length === 0) return current;
    }

    const generation = yield* GenerationService;
    const system = buildRepairSystemPrompt(locale);

    for (let attempt = 1; attempt <= MAX_REPAIR_ATTEMPTS; attempt++) {
      const strings = flaggedStrings(current, findings);
      yield* Effect.log(
        `[hcg-analyze] register repair ${String(attempt)}/${String(MAX_REPAIR_ATTEMPTS)}: ${String(strings.length)} string(s) in ${functionId} — ${findings
          .map((f) => `${f.category} "${f.term}"`)
          .join(", ")}`,
      );

      const answer = yield* generation
        .generateObject({
          functionId: `${functionId}.repair`,
          telemetryContext,
          schema: rewritesSchema,
          system,
          prompt: buildRewritePrompt({ strings, locale }),
          temperature: REPAIR_TEMPERATURE,
        })
        .pipe(Effect.timeoutOption(timeout));

      if (Option.isNone(answer)) {
        yield* Effect.logWarning(
          `[hcg-analyze] register repair in ${functionId} did not answer within the budget; draft kept as generated`,
        );
        return current;
      }

      const asked = new Set(strings.map((s) => s.path));
      current = applyRewrites(
        current,
        answer.value.rewrites.filter((rewrite) => asked.has(rewrite.path)),
      );

      findings = findingsIn(current);
      if (findings.length === 0) return current;
    }

    yield* Effect.logWarning(
      `[hcg-analyze] register repair left ${String(findings.length)} finding(s) in ${functionId} after ${String(MAX_REPAIR_ATTEMPTS)} attempts`,
      {
        findings: findings.map((f) => ({
          category: f.category,
          term: f.term,
          path: f.path,
        })),
      },
    );

    return current;
  },
);
