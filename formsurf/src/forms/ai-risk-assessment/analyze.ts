/**
 * Analysis pipeline for the AI Risk Assessment form.
 *
 * 3-phase dependency-aware architecture with inline citations:
 *   Phase 0: Direct retrieval + compliance area planning (parallel)
 *   Phase 1: All content sections — per-area compliance, risks, regulatory,
 *            additional considerations, per-timeframe roadmap
 *            (unbounded parallel, light schemas, inline [§N] citations)
 *   Phase 2: Executive summary based on actual Phase 1 results
 *
 * Citations are embedded in running text via [§N] notation referencing
 * source indexes from the research brief. Post-generation regex extracts
 * cited indexes for the reference list.
 */
import "server-only";

import { Effect } from "effect";
import { z } from "zod";

import type {
  AnalysisInput,
  AnalysisResult,
} from "@/lib/effect/services/analysis-types";
import { CitationService } from "@/lib/effect/services/CitationService";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";
import type { AnalysisReport } from "./report-schema";
import {
  complianceStatusSchema,
  riskLevelSchema,
  roadmapItemSchema,
  scoreSchema,
} from "./report-schema";
import {
  additionalConsiderationsPrompt,
  languageInstruction,
  regulatoryAlignmentPrompt,
  riskAssessmentPrompt,
} from "./section-prompts";
import {
  additionalConsiderationsSchema,
  regulatoryAlignmentSchema,
} from "./section-schemas";

// =============================================================================
// Light schemas (no citation fields — citations are inline in text)
// =============================================================================

const lightRecommendationSchema = z.object({
  title: z.string().describe("Title of the recommendation"),
  description: z.string().describe("Detailed description"),
  priority: z.enum(["low", "medium", "high", "critical"]),
  impact: z.string().describe("Expected impact"),
  effort: z.enum(["minimal", "low", "medium", "high", "extensive"]),
  timeframe: z.enum(["immediate", "short-term", "medium-term", "long-term"]),
  category: z.string().describe("Category of the recommendation"),
});

const lightComplianceAreaSchema = z.object({
  area: z.string().describe("Name of the compliance area"),
  score: scoreSchema.describe("Compliance score for this area (0-100)"),
  status: complianceStatusSchema,
  riskLevel: riskLevelSchema,
  summary: z.string().describe("Brief summary of the compliance status"),
  keyFindings: z.array(z.string()).describe("Key findings for this area"),
  recommendations: z
    .array(lightRecommendationSchema)
    .describe("Specific recommendations to improve compliance"),
  regulatoryReferences: z
    .array(z.string())
    .describe("Relevant regulatory references"),
});

const lightRiskItemSchema = z.object({
  category: z.string().describe("Risk category"),
  description: z.string().describe("Description of the risk"),
  likelihood: z.enum(["very-low", "low", "medium", "high", "very-high"]),
  impact: z.enum(["minimal", "minor", "moderate", "major", "severe"]),
  overallRisk: riskLevelSchema,
  mitigationStrategies: z.array(z.string()).describe("Strategies to mitigate"),
  timeframe: z.enum(["immediate", "short-term", "medium-term", "long-term"]),
});

const lightRiskAssessmentSchema = z.object({
  overallRiskLevel: riskLevelSchema,
  identifiedRisks: z.array(lightRiskItemSchema),
  riskMatrix: z.object({
    high: z.number(),
    medium: z.number(),
    low: z.number(),
    critical: z.number(),
  }),
  riskSummary: z.string(),
});

const lightExecutiveSummarySchema = z.object({
  overallScore: scoreSchema.describe("Overall compliance score (0-100)"),
  complianceLevel: complianceStatusSchema,
  keyStrengths: z.array(z.string()).describe("Top 3-5 key strengths"),
  criticalGaps: z.array(z.string()).describe("Critical gaps needing attention"),
  recommendationSummary: z
    .string()
    .describe("High-level recommendation summary"),
});

const areaListSchema = z.object({
  areas: z
    .array(z.string())
    .describe(
      "5-7 compliance area names to assess (e.g., 'Data Protection', 'Transparency', 'Risk Management')",
    ),
});

const roadmapTimeframeSchema = z.object({
  items: z
    .array(roadmapItemSchema)
    .describe("3-5 action items for this timeframe"),
});

// =============================================================================
// Constants
// =============================================================================

// TODO(förtroendemodellen): review adopting the diversified, budget-packed
// retrieval primitive built for the HCC single-source ticket (branch
// fix/hcc-analysis-source-coverage). This pipeline shares the raw ingredients
// of that bug: the same `retrieval.search` + coverage pass with an absolute
// 0.3 relevance floor, the same 80-char `${title}:${content.slice(0, 80)}`
// dedup key (collides on long heading paths), and the same silent 8000-char
// brief truncation below. With only 3 large documents the single-source
// symptom is masked here, but per-document ANN concentration and the
// truncation still cap how much of the AI Act/GDPR the model actually sees.
// Context and measurements: docs/hcc-single-source-root-cause.md
// Design for the replacement primitive:
//   docs/superpowers/specs/2026-08-13-hcc-source-coverage-design.md
// Diagnostics to baseline this form before/after:
//   formsurf/tests/diagnostics/hcg-source-coverage.integration.test.ts
const MAX_BRIEF_CHARS = 8000;

const CITE_INSTRUCTION = `
CITATION REQUIREMENT: Every factual claim, regulatory reference, or requirement you state MUST include an inline citation using [§N] where N is the source index number from the research context.
Example: "High-risk AI systems must implement a risk management system [§3] and maintain technical documentation [§7]."
Multiple sources: "This applies to both GDPR [§1, §5] and the AI Act [§3]."
Do NOT make uncited claims about regulations or requirements. If you cannot cite a source, state it as a general observation.`;

// =============================================================================
// Metadata
// =============================================================================

/**
 * Report metadata comes straight from the submission: the form asks for both
 * names outright, so there is nothing for the model to extract, and the report
 * version describes this pipeline, not the submission.
 */
function reportMetadata(input: AnalysisInput): AnalysisReport["metadata"] {
  const text = (fieldId: string): string => {
    const value = input.formData[fieldId];
    return typeof value === "string" ? value.trim() : "";
  };

  return {
    aiSystemName: text("ai-system-name"),
    organizationName: text("organization-name"),
  };
}

// =============================================================================
// Pipeline
// =============================================================================

export const analyze = (input: AnalysisInput) =>
  Effect.gen(function* () {
    const t0 = performance.now();
    const retrieval = yield* RetrievalService;
    const generation = yield* GenerationService;

    // --- Phase 0: Retrieval + area planning (parallel) ---
    yield* Effect.log("[analyze] Phase 0: Retrieval + area planning");

    const queries = [
      `EU AI Act ${String(input.formData.riskCategory ?? "")} risk requirements`,
      `GDPR ${String(input.formData.sector ?? "")} AI system personal data`,
      `AI transparency obligations ${String(input.formData.sector ?? "")}`,
      `AI system human oversight requirements`,
      `${String(input.formData.sector ?? "")} AI regulations compliance`,
      `AI risk assessment implementation roadmap`,
    ];

    const [searchResults, areaPlan] = yield* Effect.all(
      [
        Effect.all(
          queries.map((query) =>
            retrieval.search(query, input.knowledgeCollection, {
              maxResults: 5,
              coverage: "best-effort",
            }),
          ),
          { concurrency: 6 },
        ),
        generation.generateObject({
          functionId: "aiRiskAssessment.areaPlan",
          schema: areaListSchema,
          prompt: `Based on this AI system assessment, list 5-7 compliance areas to evaluate:\n\n${input.prompt}${languageInstruction(input.locale)}`,
          system: "List specific compliance areas relevant to this AI system.",
        }),
      ],
      { concurrency: "unbounded" },
    );

    // Deduplicate sources
    const seen = new Set<string>();
    const allSources: SourceDocument[] = [];
    let srcIdx = 0;
    for (const result of searchResults) {
      for (const doc of result.documents) {
        const key = `${doc.title}:${doc.content.slice(0, 80)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        allSources.push({ ...doc, index: srcIdx });
        srcIdx++;
      }
    }

    // Build research brief with source indexes for inline citation
    let brief = allSources
      .map((d) => `[§${String(d.index)} - ${d.title}]: ${d.content}`)
      .join("\n\n");
    if (brief.length > MAX_BRIEF_CHARS) {
      brief = `${brief.slice(0, MAX_BRIEF_CHARS)}\n\n[Research truncated for length]`;
    }

    const t1 = performance.now();
    yield* Effect.log(
      `[analyze] Phase 0: ${((t1 - t0) / 1000).toFixed(1)}s | ${String(allSources.length)} sources | ${String(areaPlan.areas.length)} areas`,
    );

    // --- Phase 1: All content generation (unbounded parallel) ---
    const citeSystem = (base: string) => `${base}${CITE_INSTRUCTION}`;
    const roadmapBase = `${brief}\n\nForm data:\n${input.prompt}`;
    const totalCalls = areaPlan.areas.length + 7;

    yield* Effect.log(
      `[analyze] Phase 1: ${String(totalCalls)} calls (unbounded parallel)`,
    );

    const [complianceAreas, fixedResults] = yield* Effect.all(
      [
        // Dynamic: per-area compliance
        Effect.all(
          areaPlan.areas.map((areaName) =>
            generation.generateObject({
              functionId: "aiRiskAssessment.complianceArea",
              telemetryContext: { area: areaName },
              schema: lightComplianceAreaSchema,
              prompt: `Assess "${areaName}" compliance.\n\n${brief}\n\nForm data:\n${input.prompt}${languageInstruction(input.locale)}`,
              system: citeSystem(
                `Assess the "${areaName}" compliance area. Include score, status, risk level, findings, recommendations, and regulatory references. Plain text only.`,
              ),
            }),
          ),
          { concurrency: "unbounded" },
        ),
        // Fixed: all other sections
        Effect.all(
          [
            generation.generateObject({
              functionId: "aiRiskAssessment.riskAssessment",
              schema: lightRiskAssessmentSchema,
              prompt: riskAssessmentPrompt(input, brief),
              system: citeSystem(
                "You are an AI compliance expert. Generate a risk assessment. Plain text, no markdown.",
              ),
            }),
            generation.generateObject({
              functionId: "aiRiskAssessment.regulatoryAlignment",
              schema: regulatoryAlignmentSchema,
              prompt: regulatoryAlignmentPrompt(input, brief),
            }),
            generation.generateObject({
              functionId: "aiRiskAssessment.additionalConsiderations",
              schema: additionalConsiderationsSchema,
              prompt: additionalConsiderationsPrompt(input, brief),
            }),
            generation.generateObject({
              functionId: "aiRiskAssessment.roadmap",
              telemetryContext: { timeframe: "immediate" },
              schema: roadmapTimeframeSchema,
              prompt: `${roadmapBase}\n\n3-5 IMMEDIATE actions (0-1 month).${languageInstruction(input.locale)}`,
              system: citeSystem("Immediate compliance actions. Plain text."),
            }),
            generation.generateObject({
              functionId: "aiRiskAssessment.roadmap",
              telemetryContext: { timeframe: "shortTerm" },
              schema: roadmapTimeframeSchema,
              prompt: `${roadmapBase}\n\n3-5 SHORT-TERM actions (1-3 months).${languageInstruction(input.locale)}`,
              system: citeSystem("Short-term actions. Plain text."),
            }),
            generation.generateObject({
              functionId: "aiRiskAssessment.roadmap",
              telemetryContext: { timeframe: "mediumTerm" },
              schema: roadmapTimeframeSchema,
              prompt: `${roadmapBase}\n\n3-5 MEDIUM-TERM actions (3-6 months).${languageInstruction(input.locale)}`,
              system: citeSystem("Medium-term actions. Plain text."),
            }),
            generation.generateObject({
              functionId: "aiRiskAssessment.roadmap",
              telemetryContext: { timeframe: "longTerm" },
              schema: roadmapTimeframeSchema,
              prompt: `${roadmapBase}\n\n3-5 LONG-TERM actions (6+ months).${languageInstruction(input.locale)}`,
              system: citeSystem("Long-term actions. Plain text."),
            }),
          ] as const,
          { concurrency: "unbounded" },
        ),
      ],
      { concurrency: "unbounded" },
    );

    // Unpack results
    const [
      riskAssessment,
      regulatoryAlignment,
      additionalConsiderations,
      roadmapImmediate,
      roadmapShort,
      roadmapMedium,
      roadmapLong,
    ] = fixedResults;
    const implementationRoadmap: AnalysisReport["implementationRoadmap"] = {
      immediate: roadmapImmediate.items,
      shortTerm: roadmapShort.items,
      mediumTerm: roadmapMedium.items,
      longTerm: roadmapLong.items,
    };

    const t2 = performance.now();
    yield* Effect.log(`[analyze] Phase 1: ${((t2 - t1) / 1000).toFixed(1)}s`);

    // --- Phase 2: Executive summary with real results ---
    yield* Effect.log("[analyze] Phase 2: Executive summary");

    const summaryContext = {
      complianceAreas: complianceAreas.map((a) => ({
        area: a.area,
        score: a.score,
        status: a.status,
        riskLevel: a.riskLevel,
        summary: a.summary,
      })),
      riskAssessment: {
        overallRiskLevel: riskAssessment.overallRiskLevel,
        riskMatrix: riskAssessment.riskMatrix,
        riskSummary: riskAssessment.riskSummary,
      },
      regulatoryAlignment: {
        euAiActCategory: regulatoryAlignment.euAiAct.riskCategory,
        gdprScore: regulatoryAlignment.gdprCompliance.score,
        gdprStatus: regulatoryAlignment.gdprCompliance.status,
      },
      roadmapItemCount:
        implementationRoadmap.immediate.length +
        implementationRoadmap.shortTerm.length +
        implementationRoadmap.mediumTerm.length +
        implementationRoadmap.longTerm.length,
    };

    const executiveSummary = yield* generation.generateObject({
      functionId: "aiRiskAssessment.executiveSummary",
      schema: lightExecutiveSummarySchema,
      prompt: `Generate an executive summary for this AI risk assessment based on actual analysis results.

## Analysis Results
${JSON.stringify(summaryContext, null, 2)}

## Research Context
${brief}

## Form Data
${input.prompt}${languageInstruction(input.locale)}`,
      system:
        "You are an AI compliance expert. The overall score should reflect the average of compliance area scores. Key strengths and critical gaps must reference specific findings. Plain text, no markdown.",
    });

    const t3 = performance.now();
    yield* Effect.log(`[analyze] Phase 2: ${((t3 - t2) / 1000).toFixed(1)}s`);

    // --- Merge report ---
    const report: AnalysisReport = {
      executiveSummary: executiveSummary as AnalysisReport["executiveSummary"],
      complianceAreas,
      riskAssessment,
      regulatoryAlignment,
      implementationRoadmap,
      industryConsiderations: undefined,
      additionalConsiderations,
      metadata: reportMetadata(input),
    };

    // --- Extract inline citations ---
    const citedIndexes = new Set<number>();
    function extractCitations(obj: unknown): void {
      if (typeof obj === "string") {
        for (const match of obj.matchAll(/§(\d+)/g)) {
          citedIndexes.add(Number(match[1]));
        }
      } else if (Array.isArray(obj)) {
        for (const item of obj) extractCitations(item);
      } else if (obj !== null && typeof obj === "object") {
        for (const value of Object.values(obj as Record<string, unknown>))
          extractCitations(value);
      }
    }
    extractCitations(report);

    // --- Best-effort citation validation ---
    const citations = yield* CitationService;
    yield* citations.validateCitations(report, allSources).pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Citation validation failed", {
          message: error.message,
          invalidIndexes: error.invalidIndexes,
        }).pipe(
          Effect.as({ valid: false, invalidIndexes: error.invalidIndexes }),
        ),
      ),
    );

    yield* Effect.log(
      `[analyze] Complete: ${((performance.now() - t0) / 1000).toFixed(1)}s | ${String(citedIndexes.size)} sources cited`,
    );

    return {
      report,
      sources: [...allSources],
    } satisfies AnalysisResult<AnalysisReport>;
  }).pipe(Effect.withSpan("aiRiskAssessment.analyze"));
