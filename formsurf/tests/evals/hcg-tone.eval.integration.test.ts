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
 *   (a) have no empty discussion point and no sentence printed twice — hard;
 *   (b) not reproduce the client's quoted sentences — hard;
 *   (c) cite only question ids that exist in the form — hard;
 *   (d) cite, per principle, only questions that were not left blank — soft.
 *
 * The score is the sentence grader (hcg-sentence-grader.ts) on the evals'
 * grader model: how many sentences misreport an answer, claim a gap the form
 * never asked about, or propose a measure. Every report has such sentences
 * today, and two runs of the grader agree on about 85 % of the sentences
 * they flag, so compare counts across runs and arms rather than against
 * zero. Only the misreport count is gated, by a ceiling per fixture
 * (MISREPORT_CEILING) that a clear regression crosses and normal variation
 * does not. The pipeline's own reviewer is not used here: it
 * gates the report, so it cannot also score it. Grading adds about four
 * grader calls and four to nine minutes per report; EVAL_GRADE=off skips it.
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

import { Duration, Effect, Option } from "effect";
import { afterAll, beforeAll, describe, it, vi } from "vitest";

import { CLIENT_EXAMPLES } from "@/forms/hcg-self-assessment/analysis-register";
import { getHcgSectionFields } from "@/forms/hcg-self-assessment/query-planner";
import type { HCGAnalysisReport } from "@/forms/hcg-self-assessment/report-schema";
import {
  EVAL_GENERATOR_LABEL,
  EVAL_JUDGE_LABEL,
  EvalJudgeLayer,
} from "../diagnostics/diag-layer";
import {
  emptyBodies,
  type FormData,
  generateReport,
  HCG_COLLECTION,
  hcgInput,
  ingestHcgKnowledge,
  repeatedSentences,
} from "./hcg-eval-kit";
import { type Grade, gradeReport } from "./hcg-sentence-grader";
import { toneFixtures } from "./hcg-tone-fixtures";
import {
  type PlainLanguageMetrics,
  plainLanguageMetrics,
} from "./plain-language-metrics";

/** `EVAL_LOCALE=no` runs the fixtures with Norwegian free text. */
const LOCALE = process.env.EVAL_LOCALE ?? "sv";
/**
 * `EVAL_PLAIN_LANGUAGE=off` is the A/B baseline: the writer runs without the
 * plain-language block. Compare the arms on the plain-language counts.
 */
const PLAIN_LANGUAGE = process.env.EVAL_PLAIN_LANGUAGE ?? "on";
/** `EVAL_SEQUENTIAL=1` runs the fixtures one report at a time, to go easy on the provider. */
const SEQUENTIAL = process.env.EVAL_SEQUENTIAL === "1";
/** `EVAL_GRADE=off` skips the sentence grader: prose counts only, minutes faster. */
const GRADE = process.env.EVAL_GRADE !== "off";
/** One grader call may take this long before the report goes ungraded. */
const GRADE_TIMEOUT = Duration.minutes(15);
/**
 * Most sentences per report that may misreport an answer, per fixture. Set
 * just above the worst count the grader has given a report of the fixture
 * (2026-12-11, Swedish and Norwegian): 21 for company-permits over the
 * thirteen reference reports in grader-baseline.json, where drafts range
 * from 9 to 21 and the one reviewed report has 18, and 8 to 11 over three
 * reviewed Swedish runs; 6 for proactive-pilot, with 0 to 5 in the
 * reference drafts. A regression tripwire: the same report graded twice
 * can differ by a few sentences, so it cannot see small changes. Lower it
 * as the writer improves. The gap and advice counts vary too much between
 * runs (6 to 52, 0 to 24) to gate.
 */
const MISREPORT_CEILING: Readonly<Record<string, number>> = {
  "company-permits": 25,
  "proactive-pilot": 10,
};

vi.mock("@/lib/ai/plain-language", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/ai/plain-language")>();
  return process.env.EVAL_PLAIN_LANGUAGE === "off"
    ? { ...actual, buildPlainLanguagePrompt: () => "" }
    : actual;
});
const COLLECTION = HCG_COLLECTION;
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
const presentIds = (formData: FormData) =>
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
  /** Null when grading was switched off or the grader did not answer in full. */
  readonly grade: Grade | null;
  readonly quotesFound: readonly string[];
  readonly unknownIds: readonly string[];
  readonly unansweredCited: readonly { areaNumber: number; ids: string[] }[];
  readonly plain: PlainLanguageMetrics;
};

const collected: RunResult[] = [];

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
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    await ingestHcgKnowledge();
  }, 1_800_000);

  afterAll(() => {
    if (collected.length === 0) return;
    console.log(
      `\n[eval] HCC tone — ${COLLECTION} — ${LOCALE}, plain language ${PLAIN_LANGUAGE} — writer ${EVAL_GENERATOR_LABEL} — grader ${GRADE ? EVAL_JUDGE_LABEL : "off"}`,
    );
    console.log(
      "[eval] fixture          | latency | misreport | gap not asked | advice | graded | quotes | unknown ids | sentences | avg words | >25 words | longest | word list | foreign",
    );
    for (const r of collected) {
      const c = r.grade?.counts;
      const count = (n: number | undefined) =>
        n === undefined ? "–" : String(n);
      const p = r.plain;
      const hits = p.wordListHits.reduce((sum, h) => sum + h.count, 0);
      console.log(
        `[eval] ${r.fixture.padEnd(16)} | ${`${(r.latencyMs / 1000).toFixed(1)}s`.padStart(7)} | ${count(c?.misreport).padStart(9)} | ${count(c?.gap).padStart(13)} | ${count(c?.advice).padStart(6)} | ${count(c?.sentences).padStart(6)} | ${String(r.quotesFound.length).padStart(6)} | ${String(r.unknownIds.length).padStart(11)} | ${String(p.sentences).padStart(9)} | ${p.averageWords.toFixed(1).padStart(9)} | ${String(p.longSentences).padStart(9)} | ${String(p.longestWords).padStart(7)} | ${String(hits).padStart(9)} | ${String(p.foreignPhrases.reduce((sum, f) => sum + f.count, 0)).padStart(7)}`,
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
      if (!r.grade) continue;
      const textOf = new Map(r.grade.sentences.map((s) => [s.sid, s]));
      for (const f of r.grade.faults) {
        const sentence = textOf.get(f.sid);
        console.log(
          `[eval] ${r.fixture} ${f.category} at ${sentence?.path ?? "?"}: ${sentence?.text ?? ""} — ${f.id ? `${f.id}: ` : ""}${f.detail}`,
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
        const input = await hcgInput(formData, LOCALE);
        const result = await generateReport(input);
        const { latencyMs } = result;

        // The score: the sentence grader on the grader model, which records
        // what each sentence says without seeing the answers and lets code
        // compare. Not the pipeline's reviewer, which already gated this
        // report and would be scoring its own work.
        const grade = GRADE
          ? Option.getOrNull(
              await Effect.runPromise(
                gradeReport({
                  report: result.report,
                  locale: LOCALE,
                  submission: input.submission,
                  timeout: GRADE_TIMEOUT,
                }).pipe(Effect.provide(EvalJudgeLayer)),
              ),
            )
          : null;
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
          grade,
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

        // The score has to exist, or the run measured nothing — soft, so the
        // deterministic checks below still report.
        if (GRADE)
          expect
            .soft(grade, "the grader did not answer every call in time")
            .not.toBeNull();

        // The one gated count — soft for the same reason.
        const ceiling = MISREPORT_CEILING[fixture];
        if (grade && ceiling !== undefined)
          expect
            .soft(
              grade.counts.misreport,
              "sentences that misreport an answer, against the fixture's ceiling",
            )
            .toBeLessThanOrEqual(ceiling);

        // (a) Nothing empty, and nothing printed twice: the defects
        // independent readers found in the samples — a discussion point with no
        // body at all, a body that only requotes an answer, and the same
        // sentence printed two to four times across sections.
        expect(emptyBodies(result.report)).toEqual([]);
        expect(repeatedSentences(result.report)).toEqual([]);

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
      // The report, then up to fifteen minutes for the slowest grader call.
      1_800_000,
    );
  }
});
