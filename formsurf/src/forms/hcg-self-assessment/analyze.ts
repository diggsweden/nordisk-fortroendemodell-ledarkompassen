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
 * Prompts live in analysis-prompts.ts (unit-tested as text); the register the
 * report must follow lives in analysis-register.ts.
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
import { dedupeReport } from "./analysis-dedupe";
import {
  checkGrounding,
  groundDraft,
  pruneUnfounded,
  withObservations,
} from "./analysis-grounding";
import {
  buildAnalysisSystemPrompt,
  buildAreaPrompt,
  buildSinglePassPrompt,
  buildSynthesisPrompt,
} from "./analysis-prompts";
import { repairRegister } from "./analysis-repair";
import { BACKGROUND_TAG, HCG_PRINCIPLES, planQueries } from "./query-planner";
import {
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

type Strategy = "per-area" | "single-pass";

/** Schemas for the per-area strategy's two synthesis passes. */
const summaryDraftSchema = z.object({
  assessmentSummary: assessmentSummaryDraftSchema,
  metadata: reportMetadataSchema,
});
const pointsDraftSchema = z.object({
  implementationRecommendations: z.array(implementationCategorySchema),
});

// =============================================================================
// Pipeline
// =============================================================================

/**
 * `HCG_ANALYSIS_STRATEGY`, validated. Missing falls back to `per-area`; an
 * unrecognised value is a deployment mistake, so it dies rather than silently
 * becoming the default — which is what the old `=== "single-pass"` ternary did.
 */
const strategyConfig = Config.literal(
  "per-area",
  "single-pass",
)("HCG_ANALYSIS_STRATEGY").pipe(Config.withDefault("per-area" as const));

/**
 * Whether the checks, the repair and the code-written corrections run at all.
 * "off" leaves the model's own draft as it came, with only the code-written
 * observations and the assembly — the arm of the A/B that measures what the
 * prompt achieves on its own. Never "off" in production.
 */
const guardsConfig = Config.literal(
  "on",
  "off",
)("HCG_ANALYSIS_GUARDS").pipe(Config.withDefault("on" as const));

/** Everything Phase 0 produces that both strategies read. */
type StrategyContext = {
  readonly input: AnalysisInput;
  readonly system: string;
  readonly languageName: string;
  readonly research: ResearchOutput;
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
  } satisfies StrategyContext;
});

/** One pass producing the whole report from the fused brief. */
const singlePass: StrategyProgram = Effect.fn("hcgSelfAssessment.singlePass")(
  function* (ctx: StrategyContext) {
    const generation = yield* GenerationService;

    const draft = yield* generation.generateObject({
      functionId: "hcgSelfAssessment.singlePass",
      timeout: ATTEMPT_TIMEOUT.synthesis,
      schema: hcgReportDraftSchema,
      system: ctx.system,
      prompt: buildSinglePassPrompt({
        brief: ctx.research.brief,
        input: ctx.input,
      }),
      temperature: 0.15,
    });

    const repaired = pruneUnfounded(
      groundDraft(
        yield* repairRegister({
          draft: groundDraft(draft, ctx.input.submission, ctx.input.locale),
          locale: ctx.input.locale,
          functionId: "hcgSelfAssessment.singlePass",
          check: (current) =>
            checkGrounding(current, ctx.input.submission, ctx.input.locale),
        }),
        ctx.input.submission,
        ctx.input.locale,
      ),
      ctx.input.submission,
      ctx.input.locale,
    );
    const report: HCGAnalysisReport = {
      assessmentSummary: finalizeSummary(repaired.assessmentSummary),
      areaAssessments: withObservations(
        repaired.areaAssessments,
        ctx.input.submission,
      ),
      implementationRecommendations: mergeImplementationCategories(
        repaired.implementationRecommendations,
      ),
      metadata: repaired.metadata,
    };

    return {
      report: overallFromAnswered(dedupeReport(report)),
      sources: ctx.research.sources,
    };
  },
);

/**
 * One pass per principle against that principle's own sub-brief and its own
 * answers, then a synthesis pass over the eight area results.
 */
const perArea: StrategyProgram = Effect.fn("hcgSelfAssessment.perArea")(
  function* (ctx: StrategyContext) {
    const generation = yield* GenerationService;

    const { submission, locale } = ctx.input;
    const check = (draft: unknown) => checkGrounding(draft, submission, locale);
    const guards = yield* Effect.orDie(guardsConfig);
    /** Code's own corrections, or the model's draft as it came (A/B arm B). */
    const settle = <T>(draft: T): T =>
      guards === "off" ? draft : groundDraft(draft, submission, locale);
    const finish = <T>(draft: T): T =>
      guards === "off"
        ? draft
        : pruneUnfounded(
            groundDraft(draft, submission, locale),
            submission,
            locale,
          );

    // --- Phase 1: One pass per principle, each repaired as soon as it lands ---
    // The repair of one principle overlaps with the generation of the others,
    // and each call carries only that principle's flagged strings.
    const repairedAreas = yield* Effect.all(
      HCG_PRINCIPLES.map((principle) =>
        Effect.gen(function* () {
          const draft = yield* generation.generateObject({
            functionId: "hcgSelfAssessment.perArea",
            timeout: ATTEMPT_TIMEOUT.area,
            telemetryContext: {
              principle: principle.number,
              area: principle.title,
            },
            schema: areaDraftSchema,
            system: ctx.system,
            prompt: buildAreaPrompt({
              principle,
              researchBrief: ctx.research.briefByTag[principle.tag] ?? "",
              backgroundBrief: ctx.research.briefByTag[BACKGROUND_TAG] ?? "",
              input: ctx.input,
              languageName: ctx.languageName,
            }),
            temperature: 0.15,
          });

          // areaNumber comes from the request, not from the model: trusting
          // the model's own numbering silently accepts duplicates.
          const numbered = settle({
            ...draft,
            areaNumber: principle.number,
          });
          if (guards === "off") return numbered;
          const repaired = yield* repairRegister({
            draft: numbered,
            locale,
            functionId: "hcgSelfAssessment.perArea",
            telemetryContext: {
              principle: principle.number,
              area: principle.title,
            },
            check,
          });
          // A rewrite may reintroduce a phrase code can settle; ground it again.
          return finish(repaired);
        }),
      ),
      { concurrency: 8 },
    );

    // The observations are written from the answers, never by the model.
    const areaAssessments = withObservations(repairedAreas, submission);

    yield* Effect.log(
      `[hcg-analyze] Phase 1: ${String(areaAssessments.length)} area assessments`,
    );

    // --- Phase 2: Summary and collected points, in parallel, over the area
    // results (not the raw sources); each repaired as soon as it lands. ---
    const [summaryPart, pointsPart] = yield* Effect.all(
      [
        Effect.gen(function* () {
          const draft = yield* generation.generateObject({
            functionId: "hcgSelfAssessment.synthesis.summary",
            timeout: ATTEMPT_TIMEOUT.synthesis,
            schema: summaryDraftSchema,
            system: ctx.system,
            prompt: buildSynthesisPrompt({
              input: ctx.input,
              areaAssessments,
              part: "summary",
            }),
            temperature: 0.15,
          });
          if (guards === "off") return draft;
          const repaired = yield* repairRegister({
            draft: settle(draft),
            locale,
            functionId: "hcgSelfAssessment.synthesis.summary",
            check,
          });
          return finish(repaired);
        }),
        Effect.gen(function* () {
          const draft = yield* generation.generateObject({
            functionId: "hcgSelfAssessment.synthesis.points",
            timeout: ATTEMPT_TIMEOUT.synthesis,
            schema: pointsDraftSchema,
            system: ctx.system,
            prompt: buildSynthesisPrompt({
              input: ctx.input,
              areaAssessments,
              part: "points",
            }),
            temperature: 0.15,
          });
          if (guards === "off") return draft;
          const repaired = yield* repairRegister({
            draft: settle(draft),
            locale,
            functionId: "hcgSelfAssessment.synthesis.points",
            check,
          });
          return finish(repaired);
        }),
      ],
      { concurrency: 2 },
    );

    const assembled = {
      assessmentSummary: finalizeSummary(summaryPart.assessmentSummary),
      areaAssessments,
      implementationRecommendations: mergeImplementationCategories(
        pointsPart.implementationRecommendations,
      ),
      metadata: summaryPart.metadata,
    };
    return {
      report:
        guards === "off"
          ? assembled
          : overallFromAnswered(dedupeReport(assembled)),
      sources: ctx.research.sources,
    };
  },
);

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
  yield* Effect.annotateCurrentSpan("strategy", strategy);

  const ctx = yield* researchPhase(input);
  return yield* STRATEGIES[strategy](ctx);
});
