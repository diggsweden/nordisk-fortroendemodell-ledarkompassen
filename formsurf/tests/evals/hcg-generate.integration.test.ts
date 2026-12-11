/**
 * GENERATE — real HCG reports into a directory, for a comparison.
 *
 * Runs the pipeline as the code has it on the tone fixtures and saves each
 * report. Nothing is scored here. To compare two versions of the code, run
 * this in each checkout into its own subdirectory, then grade both with the
 * sentence-grade eval, which prints one line per subdirectory:
 *
 *   GEN_OUT=/somewhere/before pnpm exec vitest run … hcg-generate…   (old code)
 *   GEN_OUT=/somewhere/after  pnpm exec vitest run … hcg-generate…   (new code)
 *   GRADE_DIR=/somewhere      pnpm exec vitest run … hcg-sentence-grade.eval…
 *
 * This file and what it imports from tests/ (hcg-eval-kit, hcg-tone-fixtures)
 * use nothing of the application that is recent, so they can be copied into
 * an older checkout as they are.
 *
 * GEN_LOCALES=sv,no   the report languages (default sv)
 * GEN_REPEATS=3       reports per fixture and language (default 1)
 * GEN_CONCURRENCY=2   reports generated at a time (default 1)
 * A report already in the directory is not generated again.
 */
import fs from "node:fs";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { EVAL_GENERATOR_LABEL } from "../diagnostics/diag-layer";
import { generateReport, hcgInput, ingestHcgKnowledge } from "./hcg-eval-kit";
import { toneFixtures } from "./hcg-tone-fixtures";

const OUT = process.env.GEN_OUT;
const LOCALES = (process.env.GEN_LOCALES ?? "sv")
  .split(",")
  .map((locale) => locale.trim())
  .filter((locale) => locale.length > 0);
const REPEATS = Number(process.env.GEN_REPEATS ?? "1");
const CONCURRENCY = Number(process.env.GEN_CONCURRENCY ?? "1");

describe.skipIf(!OUT || !process.env.MISTRAL_API_KEY)(
  "GENERATE: HCG reports for a comparison",
  () => {
    beforeAll(async () => {
      await ingestHcgKnowledge();
    }, 1_800_000);

    it("generates the reports that are not there yet", async () => {
      if (!OUT) return;
      fs.mkdirSync(OUT, { recursive: true });
      const jobs = LOCALES.flatMap((locale) =>
        Object.entries(toneFixtures(locale)).flatMap(([fixture, formData]) =>
          Array.from({ length: REPEATS }, (_, index) => ({
            locale,
            fixture,
            formData,
            file: path.join(
              OUT,
              `tone-${locale}-${fixture}-r${String(index + 1)}.json`,
            ),
          })),
        ),
      ).filter((job) => !fs.existsSync(job.file));
      console.log(
        `[generate] ${String(jobs.length)} report(s) to generate, ${String(CONCURRENCY)} at a time — writer ${EVAL_GENERATOR_LABEL} — guards ${process.env.HCG_ANALYSIS_GUARDS ?? "on"}`,
      );

      const failed: string[] = [];
      const queue = [...jobs];
      const worker = async () => {
        for (let job = queue.shift(); job; job = queue.shift()) {
          try {
            const input = await hcgInput(job.formData, job.locale);
            const { report, latencyMs } = await generateReport(input);
            fs.writeFileSync(
              job.file,
              `${JSON.stringify(
                {
                  fixture: job.fixture,
                  locale: job.locale,
                  // The pipeline as the code has it: no block switched off.
                  plainLanguage: "as shipped",
                  guards: process.env.HCG_ANALYSIS_GUARDS ?? "on",
                  generator: EVAL_GENERATOR_LABEL,
                  generatedAt: new Date().toISOString(),
                  latencyMs,
                  report,
                },
                null,
                2,
              )}\n`,
            );
            console.log(
              `[generate] ${path.basename(job.file)} | ${(latencyMs / 1000).toFixed(0)}s`,
            );
          } catch (error) {
            failed.push(path.basename(job.file));
            console.log(
              `[generate] ${path.basename(job.file)} | FAILED — ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      expect(failed, "reports that could not be generated").toEqual([]);
    }, 7_200_000);
  },
);
