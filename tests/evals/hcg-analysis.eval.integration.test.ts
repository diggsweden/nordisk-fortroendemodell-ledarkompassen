/**
 * EVAL — HCC analysis golden source-coverage case, both generation strategies.
 *
 * Real ChromaDB + real Mistral embeddings + real Mistral generation. No
 * recording layer: this suite spends tokens on purpose, because the ticket's
 * acceptance criterion is about what a real report actually consumes.
 *
 * The golden submission answers every question of the two principles whose
 * source families are known ("Think ahead and work proactively" → the Digdir
 * foresight family; "Safeguard privacy and transparency" → the EU digital
 * rights declaration / OECD recommendation). Each facit group must contribute
 * at least one consumed document — pre-fix, an entire analysis consumed one.
 *
 * Run:
 *   docker compose up -d chroma
 *   pnpm exec vitest run --config vitest.integration.config.ts tests/evals/
 */
import fs from "node:fs";
import path from "node:path";

import { Effect, Layer } from "effect";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { analyze } from "@/forms/hcg-self-assessment/analyze";
import {
  getHcgSectionFields,
  HCG_PRINCIPLES,
} from "@/forms/hcg-self-assessment/query-planner";
import type { HCGAnalysisReport } from "@/forms/hcg-self-assessment/report-schema";
import type { FieldValue } from "@/forms/types";
import { getKnowledgeCollection } from "@/forms/types";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import {
  DiagRetrievalLayer,
  RealGenerationLayer,
} from "../diagnostics/diag-layer";

const FORM_ID = "hcg-self-assessment";
const COLLECTION = getKnowledgeCollection(FORM_ID);
const OUTPUT_DIR = path.join(import.meta.dirname, ".output");

/**
 * Distinct-document floor. The packer's `diversityFloor` (8) is best-effort
 * "when the corpus allows"; the achievable ceiling is a property of the
 * candidate pool, not of the packer. Measured 2026-08-13 for this golden
 * submission with the dual-query planner (Task 9.5): the 17 planner queries'
 * top-20 hits now hold enough documents for the packer to reach its floor, and
 * it packs exactly 8 (single-query planner: 7).
 */
const MIN_DISTINCT_DOCS = 8;

/**
 * Latency ceiling — a "did not hang" guard, not the product goal, and not an
 * acceptance criterion (that is the facit block in `assertGolden`). Measured
 * with real Mistral across four runs: per-area 87.0–120.3 s, single-pass
 * 165.4–185.6 s, i.e. generation-side variance of ±20 s on the same
 * deterministic brief. 180_000 sat inside single-pass's spread and made the
 * suite flake on a strategy that is not the default; raised to 240_000 so the
 * guard only fires on a genuine hang. Spec goal #5 (~120 s) is compared per
 * strategy in the metrics table and spec §4, not here.
 */
const MAX_LATENCY_MS = 240_000;

// =============================================================================
// Golden fixture — derived from the schema, never hand-copied
// =============================================================================

/** Sections whose consumed sources the facit constrains. */
const FACIT_SECTIONS = ["sections.prompt-7", "sections.prompt-8"] as const;

/**
 * The principle numbers the golden submission actually answers — derived from
 * FACIT_SECTIONS so a section rename cannot silently invert the check below.
 */
const ANSWERED_PRINCIPLES = HCG_PRINCIPLES.filter((principle) =>
  (FACIT_SECTIONS as readonly string[]).includes(principle.tag),
).map((principle) => principle.number);

/**
 * One answer per question of the two facit sections. Both sections are
 * radio-only, so the free-text colour of the submission lives in the context
 * answers below (which is also what the framework-background query reads).
 */
const FACIT_SECTION_ANSWERS: Record<string, string> = {
  // sections.prompt-7 — Think ahead and work proactively
  "q16-innovation-function": "yes",
  "q19-future-scenarios": "yes",
  // sections.prompt-8 — Safeguard privacy and transparency
  "q20-service-explanation": "yes-automatically",
  "q21-readability-practices": "yes",
  "q22-privacy-info-available": "yes",
  "q18-user-opt-out": "partially-on-request",
};

const CONTEXT_ANSWERS: Record<string, FieldValue> = {
  "project-description":
    "Proaktiva tjänster-piloten: vi använder scenarioplanering och framtidspersonas för att förutse när invånare behöver stöd, och kontaktar dem innan de själva ansöker. Piloten bygger på dataminimering — vi hämtar bara de uppgifter som krävs för att avgöra om ett erbjudande är relevant — och varje utskick förklarar i klarspråk varför personen kontaktas. Invånaren kan se, rätta och återkalla sitt samtycke i tjänsten.",
  "target-audience":
    "Invånare som har rätt till stöd men sällan ansöker själva: nyblivna föräldrar, personer med nedsatt digital vana, och anhöriga som sköter ärenden för någon annan. Vi arbetar med framtidspersonas för grupper vars behov väntas förändras de närmaste tio åren.",
  "role-in-organization":
    "Tjänstedesigner med ansvar för framsyn och scenarioarbete i myndighetens innovationsfunktion, samt kontaktperson för dataskyddsfrågor i piloten.",
};

/**
 * Builds the golden submission from the schema's own section grouping. Throws
 * rather than silently under-filling if the schema gains or renames a question
 * in either facit section — an under-filled golden case would quietly change
 * what the planner's queries say.
 */
function buildGoldenFormData(): Record<string, FieldValue> {
  const sectionFields = getHcgSectionFields();
  const formData: Record<string, FieldValue> = { ...CONTEXT_ANSWERS };
  const covered = new Set<string>();

  for (const section of FACIT_SECTIONS) {
    const fields = sectionFields[section];
    if (!fields) {
      throw new Error(
        `golden fixture: "${section}" is not a section of the HCC schema (sections: ${Object.keys(sectionFields).join(", ")})`,
      );
    }
    for (const field of fields) {
      covered.add(field);
      const answer = FACIT_SECTION_ANSWERS[field];
      if (answer === undefined) {
        throw new Error(
          `golden fixture: no answer for "${field}" of ${section} — add a realistic value to FACIT_SECTION_ANSWERS`,
        );
      }
      formData[field] = answer;
    }
  }

  for (const field of Object.keys(FACIT_SECTION_ANSWERS)) {
    if (!covered.has(field)) {
      throw new Error(
        `golden fixture: "${field}" is no longer a question of ${FACIT_SECTIONS.join(" or ")} — remove it from FACIT_SECTION_ANSWERS`,
      );
    }
  }

  return formData;
}

const GOLDEN_FORM_DATA = buildGoldenFormData();

const GOLDEN_INPUT: AnalysisInput = {
  formData: GOLDEN_FORM_DATA,
  prompt: `## Form Submission Data\n\n${Object.entries(GOLDEN_FORM_DATA)
    .map(([key, value]) => `- **${key}**: ${String(value)}`)
    .join("\n")}`,
  locale: "sv",
  knowledgeCollection: COLLECTION,
};

/**
 * Required source families. At least one document per group must be among the
 * consumed sources. Matched as a filename substring of `chunkId`
 * (`${filename}#${chunk_index}`), which works for url-typed documents too.
 */
const FACIT: ReadonlyArray<{
  readonly group: string;
  readonly filenames: readonly string[];
}> = [
  {
    group: "foresight",
    filenames: [
      "digdir-fremsyn",
      "digdir-scenarioutvikling",
      "digdir-fremtidspersonas",
      "digdir-dette-er-fremsyn",
    ],
  },
  {
    group: "privacy-rights",
    filenames: ["eu-declaration-digital-rights", "OECD-LEGAL-0503"],
  },
];

// =============================================================================
// Run + metrics
// =============================================================================

type Strategy = "per-area" | "single-pass";

type Metrics = {
  readonly strategy: Strategy;
  readonly latencyMs: number;
  readonly sourceChunks: number;
  readonly distinctChunkIds: number;
  readonly distinctDocs: number;
  readonly areaCount: number;
  readonly reportChars: number;
  readonly facitMatches: Record<string, readonly string[]>;
  readonly meanScoreAnswered: number | null;
  readonly meanScoreUnanswered: number | null;
};

const mean = (values: readonly number[]): number | null =>
  values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;

const collected: Metrics[] = [];

const docKey = (source: SourceDocument) =>
  source.mediaType === "file" ? source.filename : source.url;

const chunkKey = (source: SourceDocument) =>
  source.chunkId ?? `${docKey(source)}#${String(source.index)}`;

const runAnalyze = (strategy: Strategy) =>
  Effect.runPromise(
    analyze(GOLDEN_INPUT).pipe(
      Effect.provide(Layer.mergeAll(DiagRetrievalLayer, RealGenerationLayer)),
    ),
  ).then((result) => ({ strategy, ...result }));

function measure(
  strategy: Strategy,
  report: HCGAnalysisReport,
  sources: readonly SourceDocument[],
  latencyMs: number,
): Metrics {
  const facitMatches: Record<string, string[]> = {};
  for (const { group, filenames } of FACIT) {
    facitMatches[group] = [
      ...new Set(
        sources
          .filter((source) =>
            filenames.some((name) => chunkKey(source).includes(name)),
          )
          .map((source) => docKey(source)),
      ),
    ];
  }

  return {
    strategy,
    latencyMs,
    sourceChunks: sources.length,
    distinctChunkIds: new Set(sources.map(chunkKey)).size,
    distinctDocs: new Set(sources.map(docKey)).size,
    areaCount: report.areaAssessments.length,
    reportChars: JSON.stringify(report).length,
    facitMatches,
    meanScoreAnswered: mean(
      report.areaAssessments
        .filter((area) => ANSWERED_PRINCIPLES.includes(area.areaNumber))
        .map((area) => area.score),
    ),
    meanScoreUnanswered: mean(
      report.areaAssessments
        .filter((area) => !ANSWERED_PRINCIPLES.includes(area.areaNumber))
        .map((area) => area.score),
    ),
  };
}

/**
 * Asserts the ticket's acceptance criteria for one strategy's run.
 *
 * Soft assertions throughout: an eval reports every violated metric of a run
 * it already paid for, rather than stopping at the first one.
 */
function assertGolden(metrics: Metrics) {
  // (a) Facit recall — the acceptance criterion. Never relax: a miss means the
  // analysis is again grounded in the wrong (or too few) documents.
  //
  // Was KNOWN RED (candidate-pool ANN concentration starved the foresight
  // family); RESOLVED 2026-08-13 by the dual-query planner (Task 9.5), see
  // docs/superpowers/specs/2026-08-13-hcc-source-coverage-design.md §4. If it
  // goes red again: do NOT weaken this assertion; fix retrieval instead.
  for (const { group } of FACIT) {
    expect
      .soft(
        metrics.facitMatches[group],
        `facit group "${group}" contributed no consumed source`,
      )
      .not.toHaveLength(0);
  }

  // (b) Diversity across the whole consumed set.
  expect.soft(metrics.distinctDocs).toBeGreaterThanOrEqual(MIN_DISTINCT_DOCS);

  // (c) Honesty, as far as sources alone can prove it with a real model: no
  // chunk is reported twice, and the set is not coverage-stuffed. The
  // mechanical `sources ⊆ brief` invariant is locked by the recording-layer
  // test in tests/hcg-analyze.integration.test.ts.
  expect.soft(metrics.distinctChunkIds).toBe(metrics.sourceChunks);
  expect.soft(metrics.sourceChunks).toBeLessThan(60);

  // (d) Latency.
  expect.soft(metrics.latencyMs).toBeLessThan(MAX_LATENCY_MS);

  // (e) Scoring discrimination: the golden submission answers only principles
  // 7 and 8, so the six blank principles should not score like the answered
  // ones. SOFT and directional on purpose — where the levels land is the
  // model's judgement, not a retrieval invariant.
  const { meanScoreAnswered, meanScoreUnanswered } = metrics;
  if (meanScoreAnswered !== null && meanScoreUnanswered !== null) {
    expect
      .soft(
        meanScoreUnanswered,
        `unanswered principles scored ${meanScoreUnanswered.toFixed(1)} vs ${meanScoreAnswered.toFixed(1)} for the answered ones — the report does not discriminate`,
      )
      .toBeLessThan(meanScoreAnswered);
  }
}

describe.skipIf(!process.env.MISTRAL_API_KEY)(
  "EVAL: HCC golden source coverage",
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
          yield* fk.ingestFormKnowledge(FORM_ID);
        }).pipe(Effect.provide(DiagRetrievalLayer)),
      );
    }, 1_800_000);

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    afterAll(() => {
      if (collected.length === 0) return;
      console.log(`\n[eval] HCC golden case — ${COLLECTION}`);
      console.log(
        "[eval] strategy    | latency | chunks | docs | areas | report chars | facit",
      );
      for (const m of collected) {
        const facit = FACIT.map(
          ({ group }) =>
            `${group}=${String(m.facitMatches[group]?.length ?? 0)}`,
        ).join(" ");
        console.log(
          `[eval] ${m.strategy.padEnd(11)} | ${`${(m.latencyMs / 1000).toFixed(1)}s`.padStart(7)} | ${String(m.sourceChunks).padStart(6)} | ${String(m.distinctDocs).padStart(4)} | ${String(m.areaCount).padStart(5)} | ${String(m.reportChars).padStart(12)} | ${facit}`,
        );
      }
      for (const m of collected) {
        for (const { group } of FACIT) {
          console.log(
            `[eval] ${m.strategy} facit ${group}: ${(m.facitMatches[group] ?? []).join(", ") || "NONE"}`,
          );
        }
        console.log(
          `[eval] ${m.strategy} mean score: answered(${ANSWERED_PRINCIPLES.join(",")})=${m.meanScoreAnswered?.toFixed(1) ?? "n/a"} unanswered=${m.meanScoreUnanswered?.toFixed(1) ?? "n/a"}`,
        );
      }
      console.log(`[eval] reports written to ${OUTPUT_DIR}`);
    });

    for (const strategy of ["per-area", "single-pass"] as const) {
      it(`${strategy}: consumes both facit source families with real generation`, async () => {
        vi.stubEnv("HCG_ANALYSIS_STRATEGY", strategy);

        const t0 = performance.now();
        const result = await runAnalyze(strategy);
        const latencyMs = performance.now() - t0;

        const metrics = measure(
          strategy,
          result.report,
          result.sources,
          latencyMs,
        );
        collected.push(metrics);

        // Written before the assertions so a failed run is still reviewable.
        fs.writeFileSync(
          path.join(OUTPUT_DIR, `${strategy}-report.json`),
          `${JSON.stringify(
            {
              strategy,
              collection: COLLECTION,
              locale: GOLDEN_INPUT.locale,
              generatedAt: new Date().toISOString(),
              metrics,
              sources: result.sources.map((source) => ({
                index: source.index,
                chunkId: chunkKey(source),
                title: source.title,
                relevance: source.relevance,
                chars: source.content.length,
              })),
              report: result.report,
            },
            null,
            2,
          )}\n`,
        );

        assertGolden(metrics);

        // The per-area strategy assesses all eight principles by
        // construction; single-pass leaves the count to the model, so its
        // coverage is a measured metric rather than an invariant.
        if (strategy === "per-area") {
          expect(metrics.areaCount).toBe(8);
        } else {
          expect(metrics.areaCount).toBeGreaterThan(0);
        }
      }, 600_000);
    }
  },
);
