/**
 * EVAL — Förtroendemodellen (ai-risk-assessment) baseline.
 *
 * The "no negative impact" guard for the HCC source-coverage work: this form
 * still drives the untouched `RetrievalService.search()` path (coverage
 * best-effort, inline `[§N]` citations, CitationService), so a real end-to-end
 * run here exercises every shared change the HCC ticket made underneath it.
 *
 * Real ChromaDB + real Mistral embeddings + real Mistral generation. The
 * `beforeAll` ingest embeds the full ai-risk corpus (3 files, ~1.5k chunks)
 * once — minutes on a cold collection, seconds once the hashes match.
 *
 * Run:
 *   docker compose up -d chroma
 *   pnpm exec vitest run --config vitest.integration.config.ts tests/evals/
 *
 * EVAL_LOCALE=no runs it in Norwegian, where the plain-language block is
 * on; EVAL_PLAIN_LANGUAGE=off drops the block for an A/B on latency and the
 * plain-language counts.
 */
import fs from "node:fs";
import path from "node:path";

import { Effect, Layer } from "effect";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getFormById } from "@/forms";
import { analyze } from "@/forms/ai-risk-assessment/analyze";
import { getKnowledgeCollection } from "@/forms/types";
import { formatSubmission } from "@/lib/effect/services/analysis-submission";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { CitationService } from "@/lib/effect/services/CitationService";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { prepareFieldConfigs } from "@/lib/form-utils";
import {
  DiagRetrievalLayer,
  RealGenerationLayer,
} from "../diagnostics/diag-layer";
import { createMinimalFieldState } from "../helpers/test-data";
import { plainLanguageMetrics } from "./plain-language-metrics";

const LOCALE = process.env.EVAL_LOCALE ?? "en";
const PLAIN_LANGUAGE = process.env.EVAL_PLAIN_LANGUAGE ?? "on";

vi.mock("@/lib/ai/plain-language", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/ai/plain-language")>();
  return process.env.EVAL_PLAIN_LANGUAGE === "off"
    ? { ...actual, buildPlainLanguagePrompt: () => null }
    : actual;
});

const FORM_ID = "ai-risk-assessment";
const COLLECTION = getKnowledgeCollection(FORM_ID);
const OUTPUT_DIR = path.join(import.meta.dirname, ".output");

const docKey = (source: SourceDocument) =>
  source.mediaType === "file" ? source.filename : source.url;

const FIELD_STATE = createMinimalFieldState();

/**
 * Built the way the server action builds it — `formatSubmission` with this
 * form's declared policy — not by hand. A hand-rolled prompt here is why a
 * change to the shared formatter reached this form's nine generation calls
 * without this eval noticing.
 */
const buildInput = async (): Promise<AnalysisInput> => {
  const form = getFormById(FORM_ID);
  if (!form) throw new Error(`no such form: ${FORM_ID}`);
  const fieldConfigs = await prepareFieldConfigs(FORM_ID, LOCALE);
  const submission = formatSubmission({
    fieldConfigs,
    data: FIELD_STATE as unknown as Record<string, unknown>,
    sections: form.sections,
    locale: LOCALE,
    policy: form.analysisConfiguration?.submissionPolicy,
  });
  return {
    formData: FIELD_STATE as unknown as Record<string, string | string[]>,
    prompt: submission.prompt,
    submission,
    locale: LOCALE,
    knowledgeCollection: COLLECTION,
  };
};

describe.skipIf(!process.env.MISTRAL_API_KEY)(
  "EVAL: Förtroendemodellen baseline",
  () => {
    beforeAll(async () => {
      // Defense in depth: the evals ingest, so they must never touch a dev or
      // test collection. Same guard as tests/diagnostics/.
      expect(
        process.env.CHROMA_COLLECTION_PREFIX,
        "evals must run namespaced — set CHROMA_COLLECTION_PREFIX=diag- in formsurf/.env.test",
      ).toBe("diag-");

      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
      await Effect.runPromise(
        Effect.gen(function* () {
          const fk = yield* FormKnowledgeService;
          const healthy = yield* fk.checkHealth();
          if (!healthy) {
            return yield* Effect.die(
              new Error(
                "ChromaDB unreachable — run: docker compose up -d chroma",
              ),
            );
          }
          const ingest = yield* fk.ingestFormKnowledge(FORM_ID);
          yield* Effect.log(
            `[eval] ingest ${ingest.collection}: files=${String(ingest.fileCount)} chunks=${String(ingest.chunkCount)} skipped=${String(ingest.skipped)} reindexed=${String(ingest.reindexed)}`,
          );
        }).pipe(Effect.provide(DiagRetrievalLayer)),
      );
    }, 1_800_000);

    it("produces a cited multi-source report through the shared retrieval path", async () => {
      const t0 = performance.now();
      const input = await buildInput();
      // The shared formatter must not hand this form another form's register.
      for (const phrase of [
        "Ni har svarat att",
        "report's observations",
        "never state one flatly as a fact",
      ]) {
        expect(input.prompt).not.toContain(phrase);
      }
      const result = await Effect.runPromise(
        analyze(input).pipe(
          Effect.provide(
            Layer.mergeAll(
              DiagRetrievalLayer,
              RealGenerationLayer,
              CitationService.layer,
            ),
          ),
        ),
      );
      const latencyMs = performance.now() - t0;

      const { report } = result;
      const distinctDocs = new Set(result.sources.map(docKey));
      const reportJson = JSON.stringify(report);
      const cited = /§\d+/.test(reportJson);

      const metrics = {
        collection: COLLECTION,
        generatedAt: new Date().toISOString(),
        latencyMs,
        sourceChunks: result.sources.length,
        distinctDocs: distinctDocs.size,
        docs: [...distinctDocs],
        complianceAreas: report.complianceAreas.length,
        identifiedRisks: report.riskAssessment.identifiedRisks.length,
        reportChars: reportJson.length,
        inlineCitations: cited,
        locale: LOCALE,
        plainLanguage: PLAIN_LANGUAGE,
        plain: plainLanguageMetrics(report, LOCALE),
      };

      // Written to .output like the HCC reports: vitest attributes worker
      // stdout to whichever file is mid-run, so a suite running in parallel can
      // swallow these console lines. The file is the durable record.
      fs.writeFileSync(
        path.join(
          OUTPUT_DIR,
          LOCALE === "en"
            ? "ai-risk-baseline-report.json"
            : `ai-risk-baseline-${LOCALE}-plain-${PLAIN_LANGUAGE}-report.json`,
        ),
        `${JSON.stringify({ metrics, report }, null, 2)}\n`,
      );
      console.log(
        `\n[eval] ai-risk baseline — ${COLLECTION}\n[eval] latency=${(latencyMs / 1000).toFixed(1)}s | sources=${String(metrics.sourceChunks)} chunks / ${String(metrics.distinctDocs)} docs | areas=${String(metrics.complianceAreas)} | risks=${String(metrics.identifiedRisks)} | report chars=${String(metrics.reportChars)} | inline [§N] citations=${cited ? "yes" : "NO"}`,
      );
      console.log(`[eval] docs: ${metrics.docs.join(", ")}`);

      // --- Report structure ---
      expect(report.executiveSummary.overallScore).toBeGreaterThanOrEqual(0);
      expect(report.executiveSummary.overallScore).toBeLessThanOrEqual(100);
      expect(report.executiveSummary.complianceLevel).toBeTruthy();
      expect(report.executiveSummary.keyStrengths.length).toBeGreaterThan(0);
      expect(report.complianceAreas.length).toBeGreaterThan(0);
      for (const area of report.complianceAreas) {
        expect(area.area).toBeTruthy();
        expect(area.summary).toBeTruthy();
      }
      expect(report.riskAssessment.overallRiskLevel).toBeTruthy();
      expect(report.riskAssessment.identifiedRisks.length).toBeGreaterThan(0);
      expect(report.regulatoryAlignment).toBeDefined();

      // --- Sources: search() still returns usable, multi-document context ---
      expect(result.sources.length).toBeGreaterThan(0);
      for (const source of result.sources) {
        expect(source.content).toBeTruthy();
        expect(source.title).toBeTruthy();
        expect(typeof source.index).toBe("number");
      }
      expect(distinctDocs.size).toBeGreaterThanOrEqual(2);

      // --- Citation pipeline still resolves inline references ---
      expect(cited).toBe(true);
    }, 600_000);
  },
);
