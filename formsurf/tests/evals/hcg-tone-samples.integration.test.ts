/**
 * SAMPLES — generate HCC analysis reports for human review of the register.
 *
 * Not an assertion suite: it runs real analyses on varied, seeded submissions
 * and writes each report twice — the JSON as stored, and a Markdown rendering
 * with the UI's Swedish labels and the answers the report rests on — so a
 * reviewer can read them the way a client would. It also renders the two
 * tone-eval reports, if present, the same way.
 *
 * Run:
 *   docker compose up -d chroma
 *   pnpm exec vitest run --config vitest.integration.config.ts tests/evals/hcg-tone-samples.integration.test.ts
 */
import fs from "node:fs";
import path from "node:path";

import { Effect, Layer } from "effect";
import { beforeAll, describe, expect, it } from "vitest";

import { getFormById } from "@/forms";
import { lintReport } from "@/forms/hcg-self-assessment/analysis-register";
import { reviewReport } from "@/forms/hcg-self-assessment/analysis-review";
import { analyze } from "@/forms/hcg-self-assessment/analyze";
import sv from "@/forms/hcg-self-assessment/messages/sv.json" with {
  type: "json",
};
import type { HCGAnalysisReport } from "@/forms/hcg-self-assessment/report-schema";
import type { FieldValue } from "@/forms/types";
import { getKnowledgeCollection } from "@/forms/types";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { FormService } from "@/lib/effect/services/FormService";
import {
  DiagRetrievalLayer,
  EVAL_GENERATOR_LABEL,
  EvalGenerationLayer,
} from "../diagnostics/diag-layer";
import { buildFormData, SCENARIOS, TONE_FIXTURES } from "./hcg-tone-fixtures";

const FORM_ID = "hcg-self-assessment";
const LOCALE = "sv";
const COLLECTION = getKnowledgeCollection(FORM_ID);
const OUTPUT_DIR = path.join(import.meta.dirname, ".output");

// =============================================================================
// Seeded random submissions
// =============================================================================

// =============================================================================
// Markdown rendering with the UI's Swedish labels
// =============================================================================

const R = sv.report;

function renderMarkdown(
  name: string,
  formData: Record<string, FieldValue>,
  submissionPrompt: string,
  report: HCGAnalysisReport,
  checks: readonly string[] = [],
): string {
  const lines: string[] = [];
  lines.push(`# ${R.reportTitle} — ${report.metadata.projectName}`);
  lines.push("");
  lines.push(`_${R.implementationIntro}_`);
  lines.push("");
  lines.push(`## ${R.sections.assessmentSummary}`);
  lines.push("");
  lines.push(
    `${R.summary.totalScore}: ${String(report.assessmentSummary.overallScore)} % · ${R.summary.overallLevel}: ${R.practiceLevelLabels[report.assessmentSummary.overallLevel]}${
      report.areaAssessments.some((a) => a.answered === false)
        ? ` · ${R.summary.coverage
            .replace(
              "{answered}",
              String(
                report.areaAssessments.filter((a) => a.answered !== false)
                  .length,
              ),
            )
            .replace("{total}", String(report.areaAssessments.length))}`
        : ""
    }`,
  );
  lines.push("");
  lines.push(`### ${R.summary.keyStrengths}`);
  for (const s of report.assessmentSummary.keyStrengths) lines.push(`- ${s}`);
  lines.push("");
  lines.push(`### ${R.summary.keyGaps}`);
  for (const g of report.assessmentSummary.keyGaps) lines.push(`- ${g}`);
  lines.push("");
  lines.push(report.assessmentSummary.overallRecommendation);
  lines.push("");
  lines.push(`## ${R.sections.detailedOverview}`);
  for (const area of report.areaAssessments) {
    lines.push("");
    lines.push(`### ${String(area.areaNumber)}. ${area.areaName}`);
    lines.push(
      area.answered === false
        ? R.areas.notAssessed
        : `${R.practiceLevelLabels[area.practiceLevel]} · ${R.riskLabels[area.riskLevel]} · ${R.areas.score}: ${String(area.score)} %`,
    );
    lines.push("");
    lines.push(area.summary);
    lines.push("");
    lines.push(`**${R.areas.keyObservations}**`);
    for (const o of area.keyObservations) lines.push(`- ${o}`);
    lines.push("");
    lines.push(`**${R.areas.topRecommendations}**`);
    for (const p of area.recommendations) {
      lines.push(`- **${p.title}** ${p.description}`);
    }
  }
  lines.push("");
  lines.push(`## ${R.sections.implementationRecommendations}`);
  for (const category of report.implementationRecommendations) {
    lines.push("");
    lines.push(`### ${R.implementationCategories[category.category]}`);
    for (const a of category.actions) {
      lines.push(`- **${a.title}** ${a.description}`);
    }
  }
  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push(
    "## Underlag: de svar rapporten bygger på (visas inte för användaren)",
  );
  lines.push("");
  lines.push("```");
  lines.push(submissionPrompt);
  lines.push("```");
  lines.push("");
  if (checks.length > 0) lines.push(`_Checks: ${checks.join(" · ")}_`);
  lines.push("");
  lines.push(`_Sample: ${name}. Raw answers: ${JSON.stringify(formData)}_`);
  return `${lines.join("\n")}\n`;
}

async function buildInput(
  formData: Record<string, FieldValue>,
): Promise<AnalysisInput> {
  const form = getFormById(FORM_ID, LOCALE);
  if (!form) throw new Error("form not found");
  const validation = form.schema.safeParse(formData);
  if (!validation.success) {
    throw new Error(
      `fixture is not a valid submission: ${JSON.stringify(validation.error.issues)}`,
    );
  }
  const submission = await Effect.runPromise(
    FormService.buildAnalysisSubmission(form, formData, LOCALE).pipe(
      Effect.provide(FormService.Default),
    ),
  );
  return {
    formData,
    prompt: submission.prompt,
    submission,
    locale: LOCALE,
    knowledgeCollection: COLLECTION,
  };
}

describe.skipIf(!process.env.MISTRAL_API_KEY)("SAMPLES: HCC reports", () => {
  beforeAll(async () => {
    expect(
      process.env.CHROMA_COLLECTION_PREFIX,
      "samples must run namespaced — set CHROMA_COLLECTION_PREFIX=diag- in formsurf/.env.test",
    ).toBe("diag-");
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    await Effect.runPromise(
      Effect.gen(function* () {
        const fk = yield* FormKnowledgeService;
        const healthy = yield* fk.checkHealth();
        if (!healthy) {
          return yield* Effect.dieMessage(
            "ChromaDB unreachable — run: docker compose up -d chroma",
          );
        }
        yield* fk.ingestFormKnowledge(FORM_ID);
      }).pipe(Effect.provide(DiagRetrievalLayer)),
    );
  }, 1_800_000);

  it("renders the tone-eval reports as Markdown when they exist", async () => {
    for (const [fixture, formData] of Object.entries(TONE_FIXTURES)) {
      const file = path.join(OUTPUT_DIR, `tone-${fixture}.json`);
      if (!fs.existsSync(file)) continue;
      const saved = JSON.parse(fs.readFileSync(file, "utf-8")) as {
        report: HCGAnalysisReport;
        fixture: string;
        metrics?: { latencyMs?: number };
      };
      // The answers the eval ran on, rendered the same way as for the seeded
      // samples: an independent reader has to be able to check every sentence
      // against what was actually answered.
      const input = await buildInput(formData);
      const latency = saved.metrics?.latencyMs;
      fs.writeFileSync(
        path.join(OUTPUT_DIR, `sample-${fixture}.md`),
        renderMarkdown(
          fixture,
          formData,
          input.prompt,
          saved.report,
          latency === undefined
            ? []
            : [`latency ${(latency / 1000).toFixed(1)}s`],
        ),
      );
    }
    expect(true).toBe(true);
  });

  for (const scenario of SCENARIOS) {
    it.concurrent(`${scenario.name}: generates and renders a report`, async ({
      expect,
    }) => {
      const formData = buildFormData(scenario);
      const input = await buildInput(formData);
      const t0 = performance.now();
      const result = await Effect.runPromise(
        analyze(input).pipe(
          Effect.provide(
            Layer.mergeAll(DiagRetrievalLayer, EvalGenerationLayer),
          ),
        ),
      );
      const latencyS = ((performance.now() - t0) / 1000).toFixed(1);
      const lint = lintReport(result.report, LOCALE);
      const grounding = await Effect.runPromise(
        reviewReport(result.report, input).pipe(
          Effect.provide(EvalGenerationLayer),
        ),
      );
      const checks = [
        `writer ${EVAL_GENERATOR_LABEL}`,
        `latency ${latencyS}s`,
        `register lint ${String(lint.length)}`,
        `grounding ${String(grounding.length)}`,
      ];
      console.log(`[samples] ${scenario.name}: ${checks.join(" · ")}`);
      for (const f of [...lint, ...grounding]) {
        console.log(
          `[samples] ${scenario.name} ${f.category} "${f.term}" at ${f.path ?? "?"}: ${f.excerpt}`,
        );
      }
      fs.writeFileSync(
        path.join(OUTPUT_DIR, `sample-${scenario.name}.json`),
        `${JSON.stringify({ scenario: scenario.name, formData, checks, report: result.report }, null, 2)}\n`,
      );
      fs.writeFileSync(
        path.join(OUTPUT_DIR, `sample-${scenario.name}.md`),
        renderMarkdown(
          scenario.name,
          formData,
          input.prompt,
          result.report,
          checks,
        ),
      );
      expect(result.report.areaAssessments).toHaveLength(8);
    }, 900_000);
  }
});
