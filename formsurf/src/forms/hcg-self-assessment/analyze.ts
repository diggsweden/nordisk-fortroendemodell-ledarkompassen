/**
 * Analysis pipeline for the HCG Self-Assessment form.
 *
 * Phase 0 (both strategies): submission-driven research over the HCG
 * knowledge base — two tagged queries per principle plus framework
 * background, RRF-fused, reranked and budget-packed with a global diversity
 * floor.
 *
 * Then one of two generation strategies (`HCG_ANALYSIS_STRATEGY`):
 *   - `per-area` (default): one pass per principle against that principle's
 *     own sub-brief and its own answers, then two parallel synthesis passes
 *     (summary, collected points) over the eight area results.
 *   - `single-pass`: one pass producing the whole report from the fused brief.
 *
 * Every generation is one stage of generate → review → fix (`runStage`). The
 * draft is reviewed by the word-list lint and by one model call against the
 * answers (analysis-review.ts); findings go to the string-level repair
 * (analysis-repair.ts) and the draft is reviewed again; an item that still
 * carries an unsupported claim is dropped; a claim that survives in a
 * summary, which cannot be dropped, earns one regeneration, reviewed and
 * repaired like the first draft. Only a string the rewriter was asked to fix
 * can fail its second review.
 * Nothing is printed twice. `HCG_ANALYSIS_GUARDS=off` skips all of that —
 * the A/B arm that measures what the prompts achieve alone.
 *
 * Prompts live in analysis-prompts.ts (unit-tested as text); the register the
 * report must follow in analysis-register.ts; the code-written observations
 * in analysis-observations.ts.
 *
 * The report has no inline citations — the consumed sources are returned
 * as-is and rendered by the report's "Further Reading" section.
 */
import "server-only";

import { Config, Effect } from "effect";
import { z } from "zod";
import { getLanguageName } from "@/i18n/routing";
import type {
  AnalysisError,
  AnalysisInput,
  AnalysisResult,
  ResearchOutput,
} from "@/lib/effect/services/analysis-types";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";
import type { TelemetryContext } from "@/lib/observability/ai-telemetry";
import {
  notRelevantPrinciples,
  withObservations,
} from "./analysis-observations";
import {
  buildAnalysisSystemPrompt,
  buildAreaPrompt,
  buildSinglePassPrompt,
  buildSynthesisPrompt,
  submissionForPrinciple,
} from "./analysis-prompts";
import { repairRegister } from "./analysis-repair";
import {
  dropFailing,
  dropRepeats,
  isGrounding,
  type LintFinding,
  reasonsOf,
  reviewDraft,
} from "./analysis-review";
import { BACKGROUND_TAG, HCG_PRINCIPLES, planQueries } from "./query-planner";
import {
  type AreaDraft,
  areaDraftSchema,
  assessmentSummaryDraftSchema,
  finalizeSummary,
  type HCGAnalysisReport,
  hcgReportDraftSchema,
  implementationCategorySchema,
  mergeImplementationCategories,
  overallFromAnswered,
  reportMetadataSchema,
} from "./report-schema";

// =============================================================================
// Constants
// =============================================================================

/**
 * Ceiling for the fused brief across all nine tags. The packer fills it
 * chunk-whole and reports what it had to drop (`truncatedCandidates`) — no
 * text is ever cut mid-chunk, and nothing is dropped silently.
 */
const RESEARCH_BUDGET_CHARS = 32_000;
const RESEARCH_PER_DOC_CAP = 2;
const RESEARCH_DIVERSITY_FLOOR = 8;

/**
 * Mistral `/v1/rerank` returned 404 on this account as of 2026-08-13 (route not
 * found, not a 403 — the model id or the endpoint may be wrong). Flipping this
 * to true is safe (research() degrades to RRF order on AIError) but currently
 * costs 9 failed serialized HTTP calls and 9 warning logs per analysis.
 * Investigate under a separate ticket before enabling.
 */
const RESEARCH_RERANK = false;

/**
 * How long one generation attempt may take before it counts as a stall and is
 * retried. A per-principle call normally lands in 10-20 s and the synthesis in
 * 20-30 s; without a bound, a provider that accepts the request and goes quiet
 * holds the whole analysis open (one such stall took a report from 48 s to
 * 638 s), which the two-minute target cannot absorb.
 */
const ATTEMPT_TIMEOUT = {
  area: "40 seconds",
  synthesis: "60 seconds",
} as const;

const GENERATION_TEMPERATURE = 0.15;

type Strategy = "per-area" | "single-pass";
type Guards = "on" | "off";

/** Schemas for the per-area strategy's two synthesis passes. */
const summaryDraftSchema = z.object({
  assessmentSummary: assessmentSummaryDraftSchema,
  metadata: reportMetadataSchema,
});
const pointsDraftSchema = z.object({
  implementationRecommendations: z.array(implementationCategorySchema),
});

// =============================================================================
// Configuration
// =============================================================================

/**
 * `HCG_ANALYSIS_STRATEGY`, validated. Missing falls back to `per-area`; an
 * unrecognised value is a deployment mistake, so it dies rather than silently
 * becoming the default — which is what the old `=== "single-pass"` ternary did.
 */
const strategyConfig = Config.Literals(
  ["per-area", "single-pass"],
  "HCG_ANALYSIS_STRATEGY",
).pipe(Config.withDefault("per-area" as const));

/**
 * Whether the review, the repair and the recomputed total run at all. "off"
 * leaves the model's own draft as it came, with only the code-written
 * observations and the assembly — the arm of the A/B that measures what the
 * prompts achieve on their own. Never "off" in production.
 */
const guardsConfig = Config.Literals(["on", "off"], "HCG_ANALYSIS_GUARDS").pipe(
  Config.withDefault("on" as const),
);

// =============================================================================
// generate → review → fix
// =============================================================================

/** One generation and the review-and-fix cycle around it. */
type Stage<T> = {
  /** Trace name of the generation; the review and the repair derive theirs from it. */
  readonly functionId: string;
  readonly telemetryContext?: TelemetryContext;
  /** The answers the stage rests on, as the generator saw them. */
  readonly facts: string;
  /** The generation; `avoid` carries the reasons a previous draft was rejected. */
  readonly generate: (
    avoid: readonly string[],
  ) => Effect.Effect<T, AnalysisError, GenerationService>;
};

/** A finding as it is logged: what and where, and the reviewer's reason cut short. */
const describeFindings = (findings: readonly LintFinding[]) =>
  findings.map((f) => ({
    category: f.category,
    term: f.term,
    path: f.path,
    rules: f.rules?.join(", "),
    note: f.note,
  }));

/**
 * generate → review → fix for one stage. The review is the word-list lint
 * plus one model call against the answers; the fix is the string-level
 * repair and a second review, then dropping the items that still carry an
 * unsupported claim; a claim that survives in text that cannot be dropped
 * earns one regeneration, which is reviewed and repaired like the first
 * draft. Only a string the rewriter was asked to fix can fail the second
 * review; register leftovers are kept and logged.
 */
const runStage = <T>(
  stage: Stage<T>,
  locale: string,
  guards: Guards,
): Effect.Effect<T, AnalysisError, GenerationService> =>
  Effect.gen(function* () {
    const first = yield* stage.generate([]);
    if (guards === "off") return first;

    const review = (draft: T) =>
      reviewDraft({
        draft,
        facts: stage.facts,
        functionId: stage.functionId,
        telemetryContext: stage.telemetryContext,
      });

    /** Review; repair once if anything was found; review again. */
    const reviewAndRepair = (draft: T) =>
      Effect.gen(function* () {
        const findings = yield* review(draft);
        if (findings.length === 0) return { draft, findings };
        const repaired = yield* repairRegister({
          draft,
          findings,
          locale,
          functionId: stage.functionId,
          telemetryContext: stage.telemetryContext,
        });
        // A string is judged once; a rewritten string is judged again. The
        // second review still reads the whole section for context, but a
        // finding on a string the first review passed is variance, not a
        // fault the rewriter was given a chance at, so it does not drop anything.
        const asked = new Set(findings.map((f) => f.path));
        const second = yield* review(repaired);
        const remaining = second.filter((f) => asked.has(f.path));
        const fresh = second.filter((f) => !asked.has(f.path));
        if (fresh.length > 0) {
          yield* Effect.log(
            `[hcg-analyze] ${stage.functionId}: ${String(fresh.length)} finding(s) on strings the first review passed — judged once, ignored`,
            { findings: describeFindings(fresh) },
          );
        }
        if (remaining.length > 0) {
          yield* Effect.log(
            `[hcg-analyze] ${stage.functionId}: ${String(remaining.length)} finding(s) remain after the rewrite`,
            { findings: describeFindings(remaining) },
          );
        }
        return { draft: repaired, findings: remaining };
      });

    const outcome = yield* reviewAndRepair(first);
    if (outcome.findings.length === 0) return outcome.draft;

    // What the repair could not settle: an item with an unsupported claim is
    // dropped. A summary or the closing paragraph cannot be dropped, so a
    // claim that survives there earns the stage one regeneration, told what
    // was wrong, then reviewed and repaired like the first draft.
    // (Regenerating on every grounding leftover was measured at 20–40 s per stage and resolved 5 of 21 findings; the item
    // was dropped anyway.)
    let grounding = outcome.findings.filter(isGrounding);
    let register = outcome.findings.filter((f) => !isGrounding(f));
    let { draft, dropped, kept } = dropFailing(outcome.draft, grounding);
    if (kept.length > 0) {
      const undroppable = grounding.filter((f) => kept.includes(f.path ?? ""));
      yield* Effect.log(
        `[hcg-analyze] ${stage.functionId}: regenerating — ${String(undroppable.length)} grounding finding(s) survived the repair in text that cannot be dropped`,
        { findings: describeFindings(undroppable) },
      );
      // The regenerated text is new text: it gets the same review → repair →
      // review as the first draft, so nothing is dropped without a rewrite.
      const regenerated = yield* reviewAndRepair(
        yield* stage.generate(reasonsOf(undroppable)),
      );
      grounding = regenerated.findings.filter(isGrounding);
      register = regenerated.findings.filter((f) => !isGrounding(f));
      ({ draft, dropped, kept } = dropFailing(regenerated.draft, grounding));
    }
    if (dropped.length > 0) {
      yield* Effect.logWarning(
        `[hcg-analyze] ${stage.functionId}: dropped ${String(dropped.length)} item(s) the review still failed`,
        { dropped, findings: describeFindings(grounding) },
      );
    }
    if (kept.length > 0) {
      yield* Effect.logWarning(
        `[hcg-analyze] ${stage.functionId}: ${String(kept.length)} grounding finding(s) kept — not inside a droppable item`,
        { kept, findings: describeFindings(grounding) },
      );
    }
    if (register.length > 0) {
      yield* Effect.logWarning(
        `[hcg-analyze] ${stage.functionId}: ${String(register.length)} register finding(s) left after the repair`,
        { findings: describeFindings(register) },
      );
    }
    return draft;
  });

// =============================================================================
// Pipeline
// =============================================================================

/** Everything Phase 0 produces that both strategies read. */
type StrategyContext = {
  readonly input: AnalysisInput;
  readonly system: string;
  readonly languageName: string;
  readonly research: ResearchOutput;
  readonly guards: Guards;
};

/**
 * The contract every strategy satisfies. Because `STRATEGIES` is annotated
 * `Record<Strategy, StrategyProgram>`, adding a member to `Strategy` is a type
 * error until a program exists for it, and each program's report shape is
 * checked at its own definition rather than only collectively at `analyze`.
 */
type StrategyProgram = (
  ctx: StrategyContext,
) => Effect.Effect<
  AnalysisResult<HCGAnalysisReport>,
  AnalysisError,
  GenerationService
>;

/** Phase 0 (both strategies): submission-driven research over the HCG KB. */
const researchPhase = Effect.fn("hcgSelfAssessment.research")(function* (
  input: AnalysisInput,
  guards: Guards,
) {
  const retrieval = yield* RetrievalService;

  const languageName = getLanguageName(input.locale);
  const system = buildAnalysisSystemPrompt(input.locale);

  const research = yield* retrieval.research({
    collection: input.knowledgeCollection,
    queries: planQueries(input.formData),
    budget: { maxChars: RESEARCH_BUDGET_CHARS },
    perDocCap: RESEARCH_PER_DOC_CAP,
    diversityFloor: RESEARCH_DIVERSITY_FLOOR,
    rerank: RESEARCH_RERANK,
  });

  yield* Effect.log(
    `[hcg-analyze] Phase 0: packed=${String(research.stats.packed)}/${String(research.stats.candidates)} chunks | distinctDocs=${String(research.stats.distinctDocs)} | truncatedCandidates=${String(research.stats.truncatedCandidates)} | brief=${String(research.brief.length)} chars`,
  );

  return {
    input,
    system,
    languageName,
    research,
    guards,
  } satisfies StrategyContext;
});

/** The whole submission, as the synthesis and the single pass see it. */
const wholeSubmission = (input: AnalysisInput): string =>
  input.submission?.prompt ?? input.prompt;

/**
 * The assembled report as it ships: nothing printed twice, and the total
 * taken from the answered principles. Skipped with the guards off.
 */
const finish = (
  report: HCGAnalysisReport,
  guards: Guards,
): Effect.Effect<HCGAnalysisReport> =>
  Effect.gen(function* () {
    if (guards === "off") return report;
    const { report: once, dropped } = dropRepeats(report);
    if (dropped.length > 0) {
      yield* Effect.logWarning(
        `[hcg-analyze] dropped ${String(dropped.length)} item(s) that repeated a sentence already printed`,
        { dropped },
      );
    }
    return overallFromAnswered(once);
  });

/** One pass producing the whole report from the fused brief. */
const singlePass: StrategyProgram = Effect.fn("hcgSelfAssessment.singlePass")(
  function* (ctx: StrategyContext) {
    const generation = yield* GenerationService;
    const { input, guards } = ctx;

    const draft = yield* runStage(
      {
        functionId: "hcgSelfAssessment.singlePass",
        facts: wholeSubmission(input),
        generate: (avoid) =>
          generation.generateObject({
            functionId: "hcgSelfAssessment.singlePass",
            timeout: ATTEMPT_TIMEOUT.synthesis,
            schema: hcgReportDraftSchema,
            system: ctx.system,
            prompt: buildSinglePassPrompt({
              brief: ctx.research.brief,
              input,
              avoid,
            }),
            temperature: GENERATION_TEMPERATURE,
          }),
      },
      input.locale,
      guards,
    );

    const report: HCGAnalysisReport = {
      assessmentSummary: finalizeSummary(draft.assessmentSummary),
      areaAssessments: withObservations(
        draft.areaAssessments,
        input.submission,
      ),
      implementationRecommendations: mergeImplementationCategories(
        draft.implementationRecommendations,
      ),
      metadata: draft.metadata,
    };

    return {
      report: yield* finish(report, guards),
      sources: ctx.research.sources,
    };
  },
);

/**
 * One stage per principle against that principle's own sub-brief and its own
 * answers, then two synthesis stages over the eight area results.
 */
const perArea: StrategyProgram = Effect.fn("hcgSelfAssessment.perArea")(
  function* (ctx: StrategyContext) {
    const generation = yield* GenerationService;
    const { input, guards } = ctx;
    const { locale } = input;

    // A principle the respondents answered "not relevant" throughout is not
    // assessed: no generation, no review. Asking the model anyway produced a
    // low score and gaps inferred from an answer that was not a gap. The area
    // is written here, empty, and the renderers say it does not apply.
    const notRelevant = notRelevantPrinciples(input.submission);
    const notAssessedArea = (principle: (typeof HCG_PRINCIPLES)[number]) =>
      Effect.succeed<AreaDraft>({
        areaName:
          input.submission?.sections.find((s) => s.sectionKey === principle.tag)
            ?.title ?? principle.title,
        areaNumber: principle.number,
        practiceLevel: "early",
        riskLevel: "low",
        score: 0,
        summary: "",
        recommendations: [],
        basedOn: [],
      });
    if (notRelevant.size > 0)
      yield* Effect.log(
        `[hcg-analyze] ${String(notRelevant.size)} principle(s) answered "not relevant" throughout — not assessed: ${[...notRelevant].join(", ")}`,
      );

    // --- Phase 1: one stage per principle, in parallel. The review and
    // repair of one principle overlap with the generation of the others. ---
    const areas = yield* Effect.all(
      HCG_PRINCIPLES.map((principle) => {
        if (notRelevant.has(principle.tag)) return notAssessedArea(principle);
        const telemetryContext: TelemetryContext = {
          principle: principle.number,
          area: principle.title,
        };
        return runStage(
          {
            functionId: "hcgSelfAssessment.perArea",
            telemetryContext,
            facts: submissionForPrinciple(input, principle.tag),
            generate: (avoid) =>
              generation
                .generateObject({
                  functionId: "hcgSelfAssessment.perArea",
                  timeout: ATTEMPT_TIMEOUT.area,
                  telemetryContext,
                  schema: areaDraftSchema,
                  system: ctx.system,
                  prompt: buildAreaPrompt({
                    principle,
                    researchBrief: ctx.research.briefByTag[principle.tag] ?? "",
                    backgroundBrief:
                      ctx.research.briefByTag[BACKGROUND_TAG] ?? "",
                    input,
                    languageName: ctx.languageName,
                    avoid,
                  }),
                  temperature: GENERATION_TEMPERATURE,
                })
                .pipe(
                  // areaNumber comes from the request, not from the model:
                  // trusting the model's own numbering silently accepts
                  // duplicates.
                  Effect.map((draft) => ({
                    ...draft,
                    areaNumber: principle.number,
                  })),
                ),
          },
          locale,
          guards,
        );
      }),
      { concurrency: 8 },
    );

    // The observations are written from the answers, never by the model.
    const areaAssessments = withObservations(areas, input.submission);
    // The synthesis reads across the principles that were assessed; one that
    // does not apply has nothing to read.
    const assessed = areaAssessments.filter((area) => !area.notRelevant);

    yield* Effect.log(
      `[hcg-analyze] Phase 1: ${String(areaAssessments.length)} area assessments, ${String(assessed.length)} assessed`,
    );

    // --- Phase 2: summary and collected points, in parallel, over the area
    // results (not the raw sources). ---
    const facts = wholeSubmission(input);
    // The collected points digest the per-principle points; their reviewer
    // sees those points too, so a copy can be sent back to be said in new
    // words.
    const pointsFacts = `${facts}\n\n## Points already in the report, per principle\nThe collected points under review digest these. A collected point may repeat a question as its title; its description must be new, never a sentence copied from here.\n\n${JSON.stringify(
      assessed.map((area) => ({
        areaNumber: area.areaNumber,
        points: area.recommendations.map((point) => ({
          title: point.title,
          description: point.description,
        })),
      })),
    )}`;
    const [summaryPart, pointsPart] = yield* Effect.all(
      [
        runStage(
          {
            functionId: "hcgSelfAssessment.synthesis.summary",
            facts,
            generate: (avoid) =>
              generation.generateObject({
                functionId: "hcgSelfAssessment.synthesis.summary",
                timeout: ATTEMPT_TIMEOUT.synthesis,
                schema: summaryDraftSchema,
                system: ctx.system,
                prompt: buildSynthesisPrompt({
                  input,
                  areaAssessments: assessed,
                  part: "summary",
                  avoid,
                }),
                temperature: GENERATION_TEMPERATURE,
              }),
          },
          locale,
          guards,
        ),
        runStage(
          {
            functionId: "hcgSelfAssessment.synthesis.points",
            facts: pointsFacts,
            generate: (avoid) =>
              generation.generateObject({
                functionId: "hcgSelfAssessment.synthesis.points",
                timeout: ATTEMPT_TIMEOUT.synthesis,
                schema: pointsDraftSchema,
                system: ctx.system,
                prompt: buildSynthesisPrompt({
                  input,
                  areaAssessments: assessed,
                  part: "points",
                  avoid,
                }),
                temperature: GENERATION_TEMPERATURE,
              }),
          },
          locale,
          guards,
        ),
      ],
      { concurrency: 2 },
    );

    const report: HCGAnalysisReport = {
      assessmentSummary: finalizeSummary(summaryPart.assessmentSummary),
      areaAssessments,
      implementationRecommendations: mergeImplementationCategories(
        pointsPart.implementationRecommendations,
      ),
      metadata: summaryPart.metadata,
    };
    return {
      report: yield* finish(report, guards),
      sources: ctx.research.sources,
    };
  },
);

const STRATEGIES: Record<Strategy, StrategyProgram> = {
  "per-area": perArea,
  "single-pass": singlePass,
};

/**
 * Phase 0, then the selected strategy. Each stage is its own named span, so
 * Jaeger shows which strategy ran and what it cost without needing the
 * `strategy` attribute or the stdout logs — spans time themselves.
 */
export const analyze: (
  input: AnalysisInput,
) => Effect.Effect<
  AnalysisResult<HCGAnalysisReport>,
  AnalysisError,
  RetrievalService | GenerationService
> = Effect.fn("hcgSelfAssessment.analyze")(function* (input: AnalysisInput) {
  // orDie keeps ConfigError out of the AnalysisError channel: a bad env value
  // is a defect, not an analysis failure the caller could handle.
  const strategy = yield* Effect.orDie(strategyConfig);
  const guards = yield* Effect.orDie(guardsConfig);
  yield* Effect.annotateCurrentSpan("strategy", strategy);
  yield* Effect.annotateCurrentSpan("guards", guards);
  if (guards === "off") {
    yield* Effect.logWarning(
      "[hcg-analyze] HCG_ANALYSIS_GUARDS=off: no review, no repair, no recomputed total — the model's draft ships as generated. Never in production.",
    );
  }

  const ctx = yield* researchPhase(input, guards);
  return yield* STRATEGIES[strategy](ctx);
});
