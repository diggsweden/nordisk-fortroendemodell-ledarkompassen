/**
 * Integration tests for the HCC analyze() pipeline.
 *
 * Real retrieval (ChromaDB + Mistral embeddings) against the ingested
 * `diag-hcg-self-assessment-docs` collection; the model boundary is the
 * recording layer, so these assert what the pipeline builds and hands over —
 * one generation call per principle plus synthesis, and sources that are
 * exactly the chunks the model saw.
 */
import { Effect, Layer } from "effect";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { analyze } from "@/forms/hcg-self-assessment/analyze";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { DiagRetrievalLayer } from "./diagnostics/diag-layer";
import {
  type RecordedGeneration,
  RecordingGenerationLayer,
  recordedGenerations,
} from "./helpers/recording-generation";

/** The generation calls, as opposed to the review, sentence-reading and repair calls around them. */
const generationsOf = (calls: readonly RecordedGeneration[]) =>
  calls.filter(
    (call) => !/\.(?:review|sentences|repair)$/.test(call.functionId ?? ""),
  );
const reviewsOf = (calls: readonly RecordedGeneration[]) =>
  calls.filter((call) => call.functionId?.endsWith(".review"));
const sentenceReadingsOf = (calls: readonly RecordedGeneration[]) =>
  calls.filter((call) => call.functionId?.endsWith(".sentences"));
const repairsOf = (calls: readonly RecordedGeneration[]) =>
  calls.filter((call) => call.functionId?.endsWith(".repair"));

const COLLECTION = "diag-hcg-self-assessment-docs";

const INPUT: AnalysisInput = {
  formData: {
    "project-description": "A digital application service for parental benefit",
    "target-audience": "Parents of newborns, including non-Swedish speakers",
    "role-in-organization": "Service designer",
    "q1-budget-for-involvement": "4",
    "q2-end-to-end-ownership": "2",
    "q17-data-driven-decisions": "5",
    "q4-plain-language": "3",
    "q15-offline-routes": "2",
    "q16-innovation-function": "dont-know",
    "q22-privacy-info-available": "4",
  },
  prompt:
    "## Form Submission Data\n\n- **project-description**: A digital application service for parental benefit\n- **q17-data-driven-decisions**: We run user interviews before major changes",
  locale: "en",
  knowledgeCollection: COLLECTION,
};

const runAnalyze = () =>
  Effect.runPromise(
    analyze(INPUT).pipe(
      Effect.provide(
        Layer.mergeAll(DiagRetrievalLayer, RecordingGenerationLayer),
      ),
    ),
  );

const docKey = (s: { mediaType: string; filename?: string; url?: string }) =>
  s.mediaType === "file" ? s.filename : s.url;

describe("hcg-self-assessment analyze", () => {
  beforeAll(async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        const fk = yield* FormKnowledgeService;
        const healthy = yield* fk.checkHealth();
        if (!healthy)
          return yield* Effect.die(
            new Error("chroma down — docker compose up -d chroma"),
          );
        yield* fk.ingestFormKnowledge("hcg-self-assessment");
      }).pipe(Effect.provide(DiagRetrievalLayer)),
    );
  }, 1_800_000);

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("per-area strategy: 10 research-driven generation calls, honest sources", async () => {
    vi.stubEnv("HCG_ANALYSIS_STRATEGY", "per-area");
    recordedGenerations.length = 0;

    const result = await runAnalyze();

    const generations = generationsOf(recordedGenerations);
    expect(generations).toHaveLength(10); // 8 areas + summary + collected points
    // Every stage is reviewed once; a draft the review passes is never repaired.
    expect(reviewsOf(recordedGenerations)).toHaveLength(10);
    // … and read sentence by sentence once, beside the review.
    expect(sentenceReadingsOf(recordedGenerations)).toHaveLength(10);
    expect(repairsOf(recordedGenerations)).toHaveLength(0);

    // The packer's diversity floor (8) is best-effort — "when the corpus
    // allows". With the single-query planner the union of the tags' top-20
    // chunks held only 7 distinct documents, so the floor was unreachable;
    // the dual-query planner (Task 9.5) widens the candidate pool and the
    // packer now reaches exactly its floor. Measured 2026-08-13 for this
    // input: candidates=143, packed=36, distinctDocs=8.
    const distinctDocs = new Set(result.sources.map(docKey));
    expect(distinctDocs.size).toBeGreaterThanOrEqual(8);
    expect(result.sources.length).toBeLessThan(60); // no 111-chunk stuffing
    expect(result.report.areaAssessments).toHaveLength(8);

    // Every returned source was actually shown to a model: the union of the 8
    // area prompts covers all 9 tags, so a tag-key mismatch falling through the
    // `?? ""` in the per-area prompt would surface here.
    for (const source of result.sources) {
      expect(
        generations
          .slice(0, 8)
          .some((call) => call.prompt.includes(source.content)),
      ).toBe(true);
    }

    // areaNumber is derived from request position, never from the model — the
    // recording stub returns areaNumber 1 for all eight calls.
    expect(result.report.areaAssessments.map((a) => a.areaNumber)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);

    // Each area call targets exactly one principle, in principle order.
    for (const [i, call] of generations.slice(0, 8).entries()) {
      expect(call.prompt).toContain(`Assess ONLY principle ${i + 1}:`);
      expect(call.prompt).toContain("including areaName, in English");
    }
    // Both synthesis passes see the area results, not raw sources.
    for (const call of generations.slice(8)) {
      expect(call.prompt).not.toContain("Assess ONLY principle");
      expect(call.prompt).toContain(
        "Per-Principle Assessments Already Produced",
      );
    }
    // The review sees the answers and the strings, never the research brief.
    for (const call of reviewsOf(recordedGenerations)) {
      expect(call.prompt).toContain("## The answers");
      expect(call.prompt).toContain("## Strings to review");
      expect(call.prompt).not.toContain("Research Context");
      expect(call.temperature).toBe(0);
    }
  }, 600_000);

  it("single-pass strategy: exactly 1 generation call with the packed brief", async () => {
    vi.stubEnv("HCG_ANALYSIS_STRATEGY", "single-pass");
    recordedGenerations.length = 0;

    const result = await runAnalyze();

    const generations = generationsOf(recordedGenerations);
    expect(generations).toHaveLength(1);
    expect(reviewsOf(recordedGenerations)).toHaveLength(1);
    expect(sentenceReadingsOf(recordedGenerations)).toHaveLength(1);
    expect(generations[0].prompt.length).toBeGreaterThan(8_000); // old cap is gone
    // The brief the model saw contains exactly the reported sources.
    for (const source of result.sources) {
      expect(generations[0].prompt).toContain(source.content);
    }
  }, 600_000);
});
