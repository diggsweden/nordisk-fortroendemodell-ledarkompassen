/**
 * EVAL — HCC analysis tone: a real report follows the register.
 *
 * Real ChromaDB + real Mistral embeddings + real Mistral generation, because
 * the acceptance criterion (Digg/Digdir ticket "Ton och språk i analysdelen",
 * 2026-09-02) is about the prose a real model actually writes.
 *
 * Two fixtures, both in Swedish: the golden proactive-services submission
 * that the coverage eval also uses (principles 7 and 8 answered), and a
 * reconstruction of the client's fictitious case — a permit service for
 * companies with data-driven decisions rated high — which produced the two
 * sentences the client quoted. Each report must:
 *   (a) pass the model review (no unsupported claims or register faults,
 *       third-person subjects) and a post-hoc review against the answers
 *       (nothing unsupported, nothing restated) — hard;
 *   (b) not reproduce the client's quoted sentences — hard;
 *   (c) cite only question ids that exist in the form — hard;
 *   (d) cite, per principle, only questions that were not left blank — soft.
 * The post-hoc review is a model from the same vendor as the writer, so it
 * is a measurement, not evidence of quality: that comes from an independent
 * reader going through the sample reports against the answers behind them.
 *
 * Run:
 *   docker compose up -d chroma
 *   pnpm exec vitest run --config vitest.integration.config.ts tests/evals/hcg-tone.eval.integration.test.ts
 *
 * Other report languages: EVAL_LOCALE=no|da|en|fi (the fixtures' free text
 * in that language). EVAL_PLAIN_LANGUAGE=off for the baseline without the
 * plain-language block, EVAL_SEQUENTIAL=1 for one report at a time. The
 * summary adds deterministic plain-language counts (long sentences,
 * word-list hits, another language's openers): compare those across runs,
 * not a model verdict.
 */
import fs from "node:fs";
import path from "node:path";

import { Effect, Layer } from "effect";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getFormById } from "@/forms";
import { CLIENT_EXAMPLES } from "@/forms/hcg-self-assessment/analysis-register";
import {
  type LintFinding,
  reviewReport,
} from "@/forms/hcg-self-assessment/analysis-review";
import { analyze } from "@/forms/hcg-self-assessment/analyze";
import { getHcgSectionFields } from "@/forms/hcg-self-assessment/query-planner";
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
import { toneFixtures } from "./hcg-tone-fixtures";
import {
  type PlainLanguageMetrics,
  plainLanguageMetrics,
} from "./plain-language-metrics";

const FORM_ID = "hcg-self-assessment";
/** `EVAL_LOCALE=no` runs the fixtures with Norwegian free text. */
const LOCALE = process.env.EVAL_LOCALE ?? "sv";
/**
 * `EVAL_PLAIN_LANGUAGE=off` is the A/B baseline: the writer runs without the
 * plain-language block. Compare the arms on the plain-language counts.
 */
const PLAIN_LANGUAGE = process.env.EVAL_PLAIN_LANGUAGE ?? "on";
/** `EVAL_SEQUENTIAL=1` runs the fixtures one report at a time, to go easy on the provider. */
const SEQUENTIAL = process.env.EVAL_SEQUENTIAL === "1";

vi.mock("@/lib/ai/plain-language", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/ai/plain-language")>();
  return process.env.EVAL_PLAIN_LANGUAGE === "off"
    ? { ...actual, buildPlainLanguagePrompt: () => "" }
    : actual;
});
const COLLECTION = getKnowledgeCollection(FORM_ID);
const OUTPUT_DIR = path.join(import.meta.dirname, ".output");

// =============================================================================
// Fixtures
// =============================================================================

/**
 * Text the report must never contain: the client's quoted sentences
 * (fragments), and the prompt's own example rewrites — a model that copies an
 * example into a report about a different organisation is leaking the prompt.
 */
const CLIENT_QUOTES = [
  "är etablerade praxis",
  "tydligt riktad mot företag",
  ...CLIENT_EXAMPLES.map((example) => example.after),
];

const VALID_IDS = new Set(Object.values(getHcgSectionFields()).flat());

/**
 * Questions the respondent gave any answer to. "Vet inte" and "Inte relevant"
 * count: a report may cite them to say the question is open. Blank questions
 * do not.
 */
const presentIds = (formData: Record<string, FieldValue>) =>
  new Set(
    Object.entries(formData)
      .filter(
        ([, value]) => value !== undefined && value !== null && value !== "",
      )
      .map(([id]) => id),
  );

// =============================================================================
// Run
// =============================================================================

type RunResult = {
  readonly fixture: string;
  readonly latencyMs: number;
  readonly findings: readonly LintFinding[];
  readonly grounding: readonly LintFinding[];
  readonly quotesFound: readonly string[];
  readonly unknownIds: readonly string[];
  readonly unansweredCited: readonly { areaNumber: number; ids: string[] }[];
  readonly plain: PlainLanguageMetrics;
};

const collected: RunResult[] = [];

async function buildInput(
  formData: Record<string, FieldValue>,
): Promise<AnalysisInput> {
  const form = getFormById(FORM_ID, LOCALE);
  if (!form) throw new Error("form not found");

  // Guard the fixture: an invalid answer value would silently print as a raw
  // key and the run would measure the wrong thing.
  const validation = form.schema.safeParse(formData);
  if (!validation.success) {
    throw new Error(
      `fixture is not a valid submission: ${JSON.stringify(validation.error.issues)}`,
    );
  }

  const submission = await Effect.runPromise(
    FormService.use((service) =>
      service.buildAnalysisSubmission(form, formData, LOCALE),
    ).pipe(Effect.provide(FormService.layer)),
  );

  return {
    formData,
    prompt: submission.prompt,
    submission,
    locale: LOCALE,
    knowledgeCollection: COLLECTION,
  };
}

function citedIds(report: HCGAnalysisReport): {
  all: string[];
  perArea: { areaNumber: number; ids: string[] }[];
} {
  const perArea = report.areaAssessments.map((area) => ({
    areaNumber: area.areaNumber,
    ids: [...area.basedOn],
  }));
  const all = [
    ...report.areaAssessments.flatMap((area) => [
      ...area.basedOn,
      ...area.recommendations.flatMap((point) => point.basedOn),
    ]),
    ...report.implementationRecommendations.flatMap((category) =>
      category.actions.flatMap((action) => action.basedOn),
    ),
  ];
  return { all, perArea };
}

describe.skipIf(!process.env.MISTRAL_API_KEY)("EVAL: HCC analysis tone", () => {
  beforeAll(async () => {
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
        yield* fk.ingestFormKnowledge(FORM_ID);
      }).pipe(Effect.provide(DiagRetrievalLayer)),
    );
  }, 1_800_000);

  afterAll(() => {
    if (collected.length === 0) return;
    console.log(
      `\n[eval] HCC tone — ${COLLECTION} — ${LOCALE}, plain language ${PLAIN_LANGUAGE} — writer ${EVAL_GENERATOR_LABEL}`,
    );
    console.log(
      "[eval] fixture          | latency | grounding | register | quotes | unknown ids | sentences | avg words | >25 words | longest | word list | foreign",
    );
    for (const r of collected) {
      const truth = r.grounding.filter((f) => f.category === "grounding");
      const register = r.grounding.filter((f) => f.category === "review");
      const p = r.plain;
      const hits = p.wordListHits.reduce((sum, h) => sum + h.count, 0);
      console.log(
        `[eval] ${r.fixture.padEnd(16)} | ${`${(r.latencyMs / 1000).toFixed(1)}s`.padStart(7)} | ${String(truth.length).padStart(9)} | ${String(register.length).padStart(8)} | ${String(r.quotesFound.length).padStart(6)} | ${String(r.unknownIds.length).padStart(11)} | ${String(p.sentences).padStart(9)} | ${p.averageWords.toFixed(1).padStart(9)} | ${String(p.longSentences).padStart(9)} | ${String(p.longestWords).padStart(7)} | ${String(hits).padStart(9)} | ${String(p.foreignPhrases.reduce((sum, f) => sum + f.count, 0)).padStart(7)}`,
      );
      if (p.foreignPhrases.length > 0) {
        console.log(
          `[eval] ${r.fixture} foreign: ${p.foreignPhrases.map((f) => `${f.phrase}×${String(f.count)}`).join(", ")}`,
        );
      }
      if (p.wordListHits.length > 0) {
        console.log(
          `[eval] ${r.fixture} word list: ${p.wordListHits.map((h) => `${h.word}×${String(h.count)}`).join(", ")}`,
        );
      }
    }
    for (const r of collected) {
      for (const f of [...r.findings, ...r.grounding]) {
        console.log(
          `[eval] ${r.fixture} ${f.category} "${f.term}" at ${f.path ?? "?"}: ${f.excerpt}${f.note ? ` — ${f.note}` : ""}`,
        );
      }
    }
    console.log(`[eval] reports written to ${OUTPUT_DIR}`);
  });

  for (const [fixture, formData] of Object.entries(toneFixtures(LOCALE))) {
    const testCase = SEQUENTIAL ? it : it.concurrent;
    testCase(
      `${fixture}: the generated report follows the register`,
      async ({ expect }) => {
        const input = await buildInput(formData);

        const t0 = performance.now();
        const result = await Effect.runPromise(
          analyze(input).pipe(
            Effect.provide(
              Layer.mergeAll(DiagRetrievalLayer, EvalGenerationLayer),
            ),
          ),
        );
        const latencyMs = performance.now() - t0;

        const findings: LintFinding[] = [];
        // A post-hoc review of the finished report against the whole
        // submission: a measurement of what survived the pipeline's own
        // review-and-fix cycle, by the same reviewer on the writer's model.
        // A quick count, not the score: that reviewer misses about three in
        // five faults of the kinds it was not developed on. The score is
        // hcg-tone-rejudge, which grades the saved report on Large 4.
        const grounding = await Effect.runPromise(
          reviewReport(result.report, input).pipe(
            Effect.provide(EvalGenerationLayer),
          ),
        );
        const json = JSON.stringify(result.report).toLowerCase();
        const quotesFound = CLIENT_QUOTES.filter((quote) =>
          json.includes(quote.toLowerCase()),
        );

        const { all, perArea } = citedIds(result.report);
        const unknownIds = [...new Set(all.filter((id) => !VALID_IDS.has(id)))];
        const present = presentIds(formData);
        const unansweredCited = perArea
          .map(({ areaNumber, ids }) => ({
            areaNumber,
            ids: ids.filter((id) => VALID_IDS.has(id) && !present.has(id)),
          }))
          .filter(({ ids }) => ids.length > 0);

        const run: RunResult = {
          fixture,
          latencyMs,
          findings,
          grounding,
          quotesFound,
          unknownIds,
          unansweredCited,
          plain: plainLanguageMetrics(result.report, LOCALE),
        };
        collected.push(run);

        // Written before the assertions so a failed run is still reviewable.
        fs.writeFileSync(
          path.join(
            OUTPUT_DIR,
            LOCALE === "sv" && PLAIN_LANGUAGE === "on"
              ? `tone-${fixture}.json`
              : `tone-${LOCALE}-plain-${PLAIN_LANGUAGE}-${fixture}.json`,
          ),
          `${JSON.stringify(
            {
              fixture,
              collection: COLLECTION,
              locale: LOCALE,
              plainLanguage: PLAIN_LANGUAGE,
              generator: EVAL_GENERATOR_LABEL,
              generatedAt: new Date().toISOString(),
              metrics: run,
              systemPromptChars: input.prompt.length,
              report: result.report,
            },
            null,
            2,
          )}\n`,
        );

        // (a2) Grounding — hard: a post-hoc review of the finished report finds
        // no string that claims something the answers do not support. The same
        // reviewer gates every stage in the pipeline, so a finding here survived
        // the repair, the regeneration and the drop. Register verdicts from
        // that review (a restated answer, advice inside a point) are measured,
        // not gated: the pipeline keeps and logs them by design.
        const describe = (f: LintFinding) =>
          `${f.category} "${f.term}" at ${f.path ?? "?"} — ${f.note ?? ""}`;
        expect(
          grounding.filter((f) => f.category === "grounding").map(describe),
        ).toEqual([]);

        // (a3) Nothing empty, and nothing printed twice: the defects
        // independent readers found in the samples — a discussion point with no
        // body at all, a body that only requotes an answer, and the same
        // sentence printed two to four times across sections.
        const prose: { path: string; text: string }[] = [];
        const collect = (value: unknown, path: string, key?: string) => {
          if (typeof value === "string") {
            if (key !== "keyObservations" && key !== "areaName")
              prose.push({ path, text: value });
            return;
          }
          if (Array.isArray(value)) {
            value.forEach((item, index) => {
              collect(item, `${path}[${String(index)}]`, key);
            });
            return;
          }
          if (value && typeof value === "object") {
            for (const [nested, item] of Object.entries(value)) {
              collect(item, path ? `${path}.${nested}` : nested, nested);
            }
          }
        };
        collect(result.report, "");

        const emptyBodies = prose
          .filter(
            ({ path, text }) =>
              /\.description$/.test(path) && text.trim().length < 25,
          )
          .map(({ path }) => path);
        expect(emptyBodies).toEqual([]);

        const printed = new Map<string, string>();
        const repeated: string[] = [];
        // A collected point is a digest and may repeat a question as its title.
        const digestTitle =
          /^implementationRecommendations\[\d+\]\.actions\[\d+\]\.title$/;
        for (const { path, text } of prose) {
          if (digestTitle.test(path)) continue;
          for (const sentence of text.split(/(?<=[.!?])\s+/)) {
            const key = sentence
              .toLowerCase()
              .replace(/[\s.,;:!?”“"]+/g, " ")
              .trim();
            if (key.length < 60) continue;
            const first = printed.get(key);
            if (first) repeated.push(`${first} = ${path}: ${sentence}`);
            else printed.set(key, path);
          }
        }
        expect(repeated).toEqual([]);

        // (b) The client's quoted sentences — hard.
        expect(quotesFound).toEqual([]);

        // (c) Grounding: only real question ids — hard.
        expect(unknownIds).toEqual([]);
        expect(result.report.areaAssessments).toHaveLength(8);

        // (d) Per-principle evidence is given evidence — soft. A principle
        // with no answers legitimately has an empty basedOn; citing a question
        // that was left blank as evidence is the model over-reading.
        expect.soft(unansweredCited).toEqual([]);
      },
      600_000,
    );
  }
});
