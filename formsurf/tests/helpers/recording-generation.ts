/**
 * Recording GenerationService — a measurement probe at the LLM API boundary.
 *
 * Substitutes only the model call: everything up to it (retrieval, research
 * packing, prompt assembly) runs as real project code. Used by the HCC
 * analysis tests and the source-coverage diagnostics to assert on the exact
 * prompts the pipeline hands to the model, without spending tokens.
 */
import { type Context, Effect, Layer } from "effect";

import type { GenerateObjectParams } from "@/lib/effect/services/analysis-types";
import { GenerationService } from "@/lib/effect/services/GenerationService";

export type RecordedGeneration = {
  /** `<stage>` for a generation, `<stage>.review` / `<stage>.repair` for the gate's calls. */
  functionId: string | undefined;
  system: string;
  prompt: string;
  temperature: number | undefined;
};

/** Captured calls from the recording layer, in call order. */
export const recordedGenerations: RecordedGeneration[] = [];

/**
 * One object structurally covering every shape the HCC pipeline asks for:
 * the full report, a single `areaAssessment`, and the Phase-2 composite
 * (summary + implementation recommendations + metadata). The stub returns it
 * for every generateObject call, so property access must never explode
 * regardless of which schema the caller passed.
 */
const DUMMY_HCG_REPORT = {
  assessmentSummary: {
    overallLevel: "partial",
    overallScore: 50,
    overallRecommendation: "recording stub",
    keyStrengths: [{ text: "recording stub", basedOn: [] }],
    keyGaps: [{ text: "recording stub", basedOn: [] }],
  },
  areaAssessments: [],
  implementationRecommendations: [],
  metadata: {
    projectName: "stub",
  },

  // areaAssessmentSchema fields (per-area Phase 1 returns this same object).
  areaName: "recording stub",
  areaNumber: 1,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 50,
  summary: "recording stub",
  keyObservations: ["recording stub"],
  recommendations: [],
  basedOn: [],

  // The review and the repair go through the same boundary: nothing flagged,
  // nothing rewritten, so a recorded run measures the generation prompts.
  items: [],
  rewrites: [],
};

/**
 * GenerationService substitute that records the prompt/system/temperature the
 * pipeline hands to the model boundary and returns the dummy object above.
 */
export const RecordingGenerationLayer = Layer.succeed(GenerationService, {
  generateObject: <T>(params: GenerateObjectParams<T>) => {
    recordedGenerations.push({
      functionId: params.functionId,
      system: params.system ?? "",
      prompt: params.prompt,
      temperature: params.temperature,
    });
    return Effect.succeed(DUMMY_HCG_REPORT as unknown as T);
  },
} as unknown as Context.Service.Shape<typeof GenerationService>);
