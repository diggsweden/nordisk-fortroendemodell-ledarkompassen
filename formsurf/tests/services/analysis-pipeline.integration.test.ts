/**
 * Integration test for the full 3-phase analysis pipeline.
 *
 * Tier 1+2: Requires ChromaDB (Docker) + Mistral API key.
 * Proves: Phase 0 (retrieval + planning) -> Phase 1 (parallel generation) ->
 *         Phase 2 (executive summary) produces a valid AnalysisReport.
 */

import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { analyze } from "@/forms/ai-risk-assessment/analyze";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { checkChroma, checkTier } from "../helpers/env";
import { FullTestLayer } from "../helpers/live-layer";
import { createMinimalFieldState } from "../helpers/test-data";

// Use the test collection seeded by setup-test-chroma.ts
const TEST_COLLECTION = "test-knowledge-docs";

const hasTier1 = checkTier(1);
const hasTier2 = checkTier(2);
const chromaReady = hasTier1 && hasTier2 ? await checkChroma() : false;
const canRun = hasTier1 && hasTier2 && chromaReady;

describe.skipIf(!canRun)("Analysis pipeline integration", () => {
  it("produces a complete AnalysisReport with citations", async () => {
    const fieldState = createMinimalFieldState();

    // Build a simple prompt from field state (mirrors FormService.buildAnalysisPrompt)
    const formattedFields = Object.entries(fieldState)
      .map(([key, value]) => {
        const displayValue = Array.isArray(value) ? value.join(", ") : value;
        return `- **${key}**: ${String(displayValue)}`;
      })
      .join("\n");

    const input: AnalysisInput = {
      formData: fieldState as unknown as Record<string, string | string[]>,
      prompt: `## Form Submission Data\n\n${formattedFields}`,
      locale: "en",
      knowledgeCollection: TEST_COLLECTION,
    };

    const program = Effect.gen(function* () {
      return yield* analyze(input);
    });

    const result = await Effect.runPromise(
      program.pipe(Effect.provide(FullTestLayer)),
    );

    // --- Verify report structure ---
    expect(result.report).toBeDefined();

    const { report } = result;

    // Executive summary
    expect(report.executiveSummary).toBeDefined();
    expect(report.executiveSummary.overallScore).toBeGreaterThanOrEqual(0);
    expect(report.executiveSummary.overallScore).toBeLessThanOrEqual(100);
    expect(report.executiveSummary.complianceLevel).toBeTruthy();
    expect(report.executiveSummary.keyStrengths.length).toBeGreaterThan(0);
    expect(report.executiveSummary.recommendationSummary).toBeTruthy();

    // Compliance areas
    expect(report.complianceAreas.length).toBeGreaterThan(0);
    for (const area of report.complianceAreas) {
      expect(area.area).toBeTruthy();
      expect(area.score).toBeGreaterThanOrEqual(0);
      expect(area.score).toBeLessThanOrEqual(100);
      expect(area.status).toBeTruthy();
      expect(area.summary).toBeTruthy();
    }

    // Risk assessment
    expect(report.riskAssessment).toBeDefined();
    expect(report.riskAssessment.overallRiskLevel).toBeTruthy();
    expect(report.riskAssessment.identifiedRisks.length).toBeGreaterThan(0);
    expect(report.riskAssessment.riskSummary).toBeTruthy();

    // Regulatory alignment
    expect(report.regulatoryAlignment).toBeDefined();

    // --- Verify sources ---
    expect(result.sources.length).toBeGreaterThan(0);
    for (const source of result.sources) {
      expect(source.content).toBeTruthy();
      expect(source.title).toBeTruthy();
      expect(typeof source.index).toBe("number");
    }

    // --- Verify inline citations exist ---
    const reportJson = JSON.stringify(report);
    const citationPattern = /§\d+/;
    expect(citationPattern.test(reportJson)).toBe(true);
  }, 120_000);
});
