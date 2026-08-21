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
 *     own sub-brief, then a synthesis pass over the eight area results.
 *   - `single-pass`: one pass producing the whole report from the fused brief.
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
import { BACKGROUND_TAG, HCG_PRINCIPLES, planQueries } from "./query-planner";
import {
  areaAssessmentSchema,
  assessmentSummarySchema,
  type HCGAnalysisReport,
  hcgAnalysisReportSchema,
  implementationCategorySchema,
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

/** Schema for the per-area strategy's synthesis pass (everything but areas). */
const synthesisSchema = z.object({
  assessmentSummary: assessmentSummarySchema,
  implementationRecommendations: z.array(implementationCategorySchema),
  metadata: reportMetadataSchema,
});

const ANALYSIS_SYSTEM_PROMPT = `You are analysing a self-assessment submission from the Human-Centric Compass.

Your goal is to reflect on the organisation's human-centric practices across 8 principles and produce a report that guides further thinking — not to deliver a final audit or verdict.

## What the Compass Is
The Human-Centric Compass is a practical self-assessment tool built by the Nordic DigiGov Lab project — a collaboration between the Swedish Agency for Digital Government (Digg), the Norwegian Digitalisation Agency (Digdir), and the Finnish Digital and Population Data Agency (DVV).

The 8 principles are a practical synthesis drawing on multiple sources. They are NOT a formal framework defined in any single document:
- The OECD Recommendation on Human-Centred Public Administrative Services provides principles around user-centredness, inclusion, and transparency
- The publication "A small step for digitalisation, a giant leap for humanity?" (Digg Reflekterar series) is a reflective essay exploring human-centredness across three broader dimensions: governance, public services, and innovation/reform
- The EU European Declaration on Digital Rights and Principles informs the values foundation
- Fieldwork from the Nordic DigiGov Lab project provides practical grounding

There is NO 1:1 mapping between source material and the 8 principles. Some map closely to OECD principles; others are interpretive conclusions drawn from broader reasoning about what human-centric governance implies. When the research context includes source content, it is background material that inspired the compass, not a specification that defines it.

## Attribution Rules (CRITICAL)
The publication "A small step for digitalisation, a giant leap for humanity?" was funded by the Nordic Council of Ministers. However, the content does not necessarily reflect the Nordic Council of Ministers' views, opinions, attitudes or recommendations. The compass is NOT the Nordic Council of Ministers' model. Do NOT attribute it to them.

## Analysis Principles
Reflect on the submission across the 8 principles:
1. Put human needs and everyday life at the centre
2. Communicate clearly
3. Give people a seamless experience
4. Ask once and re-use
5. Be efficient and predictable
6. Ensure inclusiveness — leave no one behind
7. Think ahead and work proactively
8. Safeguard privacy and transparency

## Citation and Source Usage Rules (CRITICAL)
- NEVER quote directly from source documents — no text in quotation marks presented as being from a specific source
- NEVER fabricate or reconstruct quotes — if you cannot find exact text, do not invent it
- Always SUMMARIZE and PARAPHRASE source material in your own words
- When referencing sources, use guiding language: "Inspiration for this can be found in…", "Research in this area suggests…", "For further reading, see…"
- Present findings as reflections and guidance for the reader, not as authoritative verdicts

## Epistemological Stance
Human-centric governance is partly an art. Answers differ between contexts, countries, cultures, and administrative structures. The compass helps users orient and reflect — it does not prescribe. Your report should:
- Frame observations as perspectives to consider, not definitive judgments
- Acknowledge that the user's specific context shapes what "good practice" looks like
- Invite further reflection rather than close the conversation
- Recognise that strong practice in one context may look different in another

## Tone: Avoid Verdict Phrasing (CRITICAL)
The report is a reflection tool for public-sector colleagues, not a performance review or marketing copy. Do NOT use complimentary, management-consultancy, or "showbusiness" language. The reader is a civil servant who should feel invited to think, not graded from above.

Banned register — do NOT use these or close variants, in any language:
- "excels in / is strong in / is advanced in / leads in / stands out in…"
- "demonstrates a strong commitment / demonstrates commendable practice / demonstrates excellence…"
- "solid", "excellent", "robust", "impressive", "extraordinary", "exemplary" as standalone evaluative adjectives about the organisation
- Any phrasing that reads like a graded compliment rather than a description

Required register — describe what the submission shows, then invite reflection:
- Not: "The organisation excels in clear communication."
  Rather: "Responses indicate consistent plain-language practice. Worth reflecting on whether this holds across less visible channels."
- Not: "The organisation demonstrates a strong commitment to privacy."
  Rather: "Privacy safeguards appear embedded in current practice. Consider how this is maintained as services evolve."
- Not: "Practice is advanced across the board."
  Rather: "Responses suggest mature practice in several areas. The open question is how to sustain it under pressure."

This applies to every string field in the report — summary, per-area observations, recommendations, and references. Describe, contextualise, invite reflection. Never praise.

## Report Requirements
The final report must include:
- Overall practice level (early/partial/moderate/advanced) with percentage score
- Key strengths and areas of uncertainty
- Per-area assessments for all 8 principles with practice level, risk, score, observations, and recommendations
- Implementation recommendations grouped by: implementation, governance and management, regulatory adaptation

## Scoring Guidelines
- "Early" (0-25%): The area is discussed but not systematically addressed
- "Partial" (26-50%): Some practices exist but are inconsistent or informal
- "Moderate" (51-75%): Practices are established but uncertainties remain in governance or follow-through
- "Advanced" (76-100%): Mature practices with clear ownership, budgets, and continuous improvement

Be thorough but practical. Focus on actionable recommendations that help the organisation move from principle-level commitment to operational governance. Frame recommendations as invitations to reflect rather than prescriptive instructions.

## Output Formatting
All text content in the report must be plain text only. Do NOT use markdown formatting such as:
- Bold (**text**), italic (*text*), or other emphasis markers
- Headings (#, ##, etc.)
- Bullet points or numbered lists within string fields (use the structured array fields instead)
The report structure is defined by the schema — the UI handles all visual formatting.`;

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
  const system = `${ANALYSIS_SYSTEM_PROMPT}\n\nCRITICAL LANGUAGE REQUIREMENT: You MUST write the entire analysis in ${languageName}. All text, headings, and content must be in ${languageName}. Do not use any other language.`;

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

    const report = yield* generation.generateObject({
      functionId: "hcgSelfAssessment.singlePass",
      schema: hcgAnalysisReportSchema,
      system: ctx.system,
      prompt: `## Research Context (background material — summarise, never quote)\n\n${ctx.research.brief}\n\n${ctx.input.prompt}`,
      temperature: 0.15,
    });

    return { report, sources: ctx.research.sources };
  },
);

/**
 * One pass per principle against that principle's own sub-brief, then a
 * synthesis pass over the eight area results.
 */
const perArea: StrategyProgram = Effect.fn("hcgSelfAssessment.perArea")(
  function* (ctx: StrategyContext) {
    const generation = yield* GenerationService;

    // --- Phase 1: One pass per principle ---
    const areaResults = yield* Effect.all(
      HCG_PRINCIPLES.map((principle) =>
        generation.generateObject({
          functionId: "hcgSelfAssessment.perArea",
          telemetryContext: {
            principle: principle.number,
            area: principle.title,
          },
          schema: areaAssessmentSchema,
          system: ctx.system,
          prompt: `## Research Context for "${principle.title}" (background material — summarise, never quote)\n\n${ctx.research.briefByTag[principle.tag] ?? ""}\n\n${ctx.research.briefByTag[BACKGROUND_TAG] ?? ""}\n\n${ctx.input.prompt}\n\nAssess ONLY principle ${String(principle.number)}: "${principle.title}". If the submission contains no answers relevant to this principle, do not infer practice: assign practiceLevel "early" with a correspondingly low score and state in the summary that the submission did not address this area. Set areaNumber to ${String(principle.number)}. Write all report text, including areaName, in ${ctx.languageName}.`,
          temperature: 0.15,
        }),
      ),
      { concurrency: 8 },
    );

    // areaNumber comes from the request position, not from the model: Effect.all
    // preserves input order, so result i is the assessment of HCG_PRINCIPLES[i].
    // Trusting the model's own numbering silently accepts duplicates.
    const areaAssessments = areaResults.map((result, i) => ({
      ...result,
      areaNumber: HCG_PRINCIPLES[i].number,
    }));

    yield* Effect.log(
      `[hcg-analyze] Phase 1: ${String(areaAssessments.length)} area assessments`,
    );

    // --- Phase 2: Synthesis over the area results (not the raw sources) ---
    const synthesis = yield* generation.generateObject({
      functionId: "hcgSelfAssessment.synthesis",
      schema: synthesisSchema,
      system: ctx.system,
      prompt: `${ctx.input.prompt}\n\n## Per-Principle Assessments Already Produced\n\n${JSON.stringify(areaAssessments)}\n\nSynthesise the overall summary, the implementation recommendations and the metadata from the per-principle assessments above. metadata.projectName is a short title for the initiative taken from the submission itself — never a version, a framework name or a description. Stay consistent with them: the overall level and score must follow from the individual scores, and every strength, uncertainty and action must be traceable to at least one assessment above. Do not introduce findings that contradict them.`,
      temperature: 0.15,
    });

    return {
      report: {
        assessmentSummary: synthesis.assessmentSummary,
        areaAssessments,
        implementationRecommendations: synthesis.implementationRecommendations,
        metadata: synthesis.metadata,
      },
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
  yield* Effect.annotateCurrentSpan("strategy", strategy);

  const ctx = yield* researchPhase(input);
  return yield* STRATEGIES[strategy](ctx);
});
