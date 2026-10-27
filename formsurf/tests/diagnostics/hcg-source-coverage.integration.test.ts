/**
 * DIAGNOSTIC — HCC "analysis uses only one source" ticket.
 *
 * TEMPORARY investigation suite, not a regression suite: it prints evidence
 * at every boundary of the analysis retrieval path and only hard-fails on
 * environment problems (ChromaDB down, ingestion produced nothing).
 *
 * Boundaries instrumented (all REAL project code, see diag-layer.ts):
 *   Probe A   ingestion state        — what is actually in the collection
 *   Probe B   ARCHIVED pre-fix probe — the seven hardcoded queries analyze()
 *                                      used before planQueries()/research();
 *                                      kept verbatim as the before-picture
 *                                      (see the comment above RESEARCH_QUERIES)
 *                                      and as the source of the per-query
 *                                      hits Probe C's dedup-key evidence reads
 *   Probe B′  research() pipeline    — planQueries() → research(): the
 *                                      after-picture, per-tag doc coverage
 *                                      and packing stats
 *   Probe C   brief assembly         — real analyze() (single-pass strategy)
 *                                      with a recording probe at the LLM
 *                                      boundary: what the model SEES vs what
 *                                      the report DISPLAYS as sources
 *   Probe C′  per-area generation    — real analyze() (default per-area
 *                                      strategy): docs the model sees at each
 *                                      of the 9 generation calls
 *   Probe D   full end-to-end        — real Mistral generation (needs API key)
 *
 * Run:
 *   docker compose up -d chroma
 *   pnpm -C formsurf exec vitest run --config vitest.integration.config.ts \
 *     tests/diagnostics/hcg-source-coverage.integration.test.ts
 */
import { Effect, Layer } from "effect";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { analyze } from "@/forms/hcg-self-assessment/analyze";
import {
  HCG_PRINCIPLES,
  planQueries,
} from "@/forms/hcg-self-assessment/query-planner";
import type { FieldValue } from "@/forms/types";
import { getKnowledgeCollection } from "@/forms/types";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { ChromaProvider } from "@/lib/effect/services/ChromaProvider";
import type {
  KnowledgeMetadata,
  SourceDocument,
} from "@/lib/effect/services/FormKnowledgeService";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";
import {
  RecordingGenerationLayer,
  recordedGenerations,
} from "../helpers/recording-generation";
import {
  DiagRetrievalLayer,
  HAS_MISTRAL_KEY,
  RealGenerationLayer,
} from "./diag-layer";

const FORM_ID = "hcg-self-assessment";

// The PRE-FIX topic queries and search config analyze() used before it moved
// to planQueries() + RetrievalService.research(). Kept verbatim on purpose:
// Probe B's per-boundary numbers are only comparable across the fix if the
// queries stay fixed.
const RESEARCH_QUERIES = [
  "human-centric digitalisation Nordic countries research",
  "OECD human-centred administrative services principles",
  "put human needs and everyday life at the centre of digital services",
  "clear communication seamless experience ask once re-use",
  "inclusiveness leave no one behind digital services",
  "proactive anticipatory governance foresight public sector",
  "privacy transparency digital governance",
];
const HCG_SEARCH_CONFIG = { maxResults: 4, coverage: "best-effort" } as const;

// Sample submission shared by Probes B′ and C′ — touches enough principle
// sections to exercise planQueries()'s per-tag submission queries, matching
// the input already measured in tests/hcg-analyze.integration.test.ts
// (distinctDocs=8 for the per-area strategy, 2026-08-13).
const SAMPLE_FORM_DATA: Record<string, FieldValue> = {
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
};
const SAMPLE_PROMPT =
  "## Form Submission Data\n\n- **project-description**: A digital application service for parental benefit\n- **q17-data-driven-decisions**: We run user interviews before major changes";

const docKey = (d: SourceDocument) =>
  d.mediaType === "file" ? d.filename : (d.url ?? d.title);

const fmt = (n: number | undefined) =>
  n === undefined ? "  n/a" : n.toFixed(3).padStart(6);

const trunc = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, n - 1)}…` : s;

describe("HCC source-coverage diagnostics", () => {
  const collection = getKnowledgeCollection(FORM_ID);

  // Shared across probes (vitest runs `it`s in this file sequentially).
  const perQueryFinal = new Map<string, readonly SourceDocument[]>();

  beforeAll(async () => {
    expect(
      process.env.CHROMA_COLLECTION_PREFIX,
      "diagnostics must run namespaced — set CHROMA_COLLECTION_PREFIX=diag- in formsurf/.env.test",
    ).toBe("diag-");

    const program = Effect.gen(function* () {
      const fk = yield* FormKnowledgeService;
      const healthy = yield* fk.checkHealth();
      if (!healthy) {
        return yield* Effect.die(
          new Error("ChromaDB unreachable — run: docker compose up -d chroma"),
        );
      }
      const result = yield* fk.ingestFormKnowledge(FORM_ID);
      return result;
    });

    const ingest = await Effect.runPromise(
      program.pipe(Effect.provide(DiagRetrievalLayer)),
    );
    console.log(
      `\n[diag] mode=${HAS_MISTRAL_KEY ? "MISTRAL (production-accurate)" : "LOCAL ONNX (mechanism-only, magnitudes indicative)"}`,
    );
    console.log(
      `[diag] ingest ${ingest.collection}: files=${ingest.fileCount} chunks=${ingest.chunkCount} skipped=${ingest.skipped} reindexed=${ingest.reindexed} removed=${ingest.removed}`,
    );
  }, 1_800_000);

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("Probe A — corpus state: every knowledge file present, chunk counts, url metadata", async () => {
    const program = Effect.gen(function* () {
      const fk = yield* FormKnowledgeService;
      const { client, embeddingFunction } = yield* ChromaProvider;

      const onDisk = yield* fk.getKnowledgeFiles(FORM_ID);
      const inChroma = yield* fk.listDocuments(collection);

      // Raw chunk count straight from Chroma (listDocuments could itself be
      // lossy — count independently).
      const col = yield* Effect.promise(() =>
        client.getCollection({ name: collection, embeddingFunction }),
      );
      const totalChunks = yield* Effect.promise(() => col.count());

      // Distance-space evidence: stored vector norms + collection config.
      const sample = yield* Effect.promise(() =>
        col.get({ limit: 3, include: ["embeddings"] }),
      );
      const norms = (sample.embeddings ?? []).map((e) =>
        Math.sqrt(e.reduce((acc, x) => acc + x * x, 0)),
      );
      const config = (col as { configuration?: unknown }).configuration;

      return { onDisk, inChroma, totalChunks, norms, config };
    });

    const r = await Effect.runPromise(
      program.pipe(Effect.provide(DiagRetrievalLayer)),
    );

    console.log(
      `\n[A] knowledge files on disk: ${r.onDisk.length} | documents in Chroma: ${r.inChroma.length} | chunks (collection.count): ${r.totalChunks}`,
    );
    console.log(`[A] collection config: ${JSON.stringify(r.config ?? "n/a")}`);
    console.log(
      `[A] sample stored-vector norms: ${r.norms.map((n) => n.toFixed(4)).join(", ")} (norm≈1 ⇒ squared-L2 distance = 2−2·cosine, range 0–4)`,
    );

    const missing = r.onDisk.filter(
      (f) => !r.inChroma.some((d) => d.filename === f.filename),
    );
    const withUrl = r.inChroma.filter((d) => d.url !== null);
    console.log(
      `[A] docs with url metadata: ${withUrl.length}/${r.inChroma.length} (source:-frontmatter files lose their link)`,
    );
    for (const d of [...r.inChroma].sort(
      (a, b) => b.chunkCount - a.chunkCount,
    )) {
      console.log(
        `[A]   ${String(d.chunkCount).padStart(4)} chunks | url=${d.url ? "yes" : "NO "} | ${trunc(d.filename, 60)}`,
      );
    }
    if (missing.length > 0) {
      console.log(
        `[A] ⚠ MISSING from Chroma: ${missing.map((f) => f.filename).join(", ")}`,
      );
    }

    expect(r.totalChunks).toBeGreaterThan(0);
    expect(missing).toEqual([]);
    // Post-fix (source:-frontmatter widened + reindex): 21/23 docs now carry
    // a url, up from the pre-fix count. Tightened from >0 to a real floor.
    expect(withUrl.length).toBeGreaterThanOrEqual(20);
  }, 300_000);

  it("Probe B (ARCHIVED pre-fix comparison) — per-query: raw ANN hits → relevance floor → coverage pass", async () => {
    const program = Effect.gen(function* () {
      const fk = yield* FormKnowledgeService;
      const retrieval = yield* RetrievalService;
      const { client, embeddingFunction } = yield* ChromaProvider;
      const col = yield* Effect.promise(() =>
        client.getCollection({ name: collection, embeddingFunction }),
      );

      const rows: Array<{
        query: string;
        raw: Array<{ relevance: number; filename: string }>;
        afterFloor: readonly SourceDocument[];
        final: readonly SourceDocument[];
      }> = [];

      for (const query of RESEARCH_QUERIES) {
        // Boundary 1 — raw ANN result, BEFORE any project-side filtering.
        const raw = yield* Effect.promise(() =>
          col.query<KnowledgeMetadata>({
            queryTexts: [query],
            nResults: 10,
          }),
        );
        const rawRows = (raw.metadatas[0] ?? []).map((m, i) => ({
          relevance: 1 - (raw.distances[0]?.[i] ?? Number.NaN),
          filename: (m as KnowledgeMetadata | null)?.filename ?? "?",
        }));

        // Boundary 2 — searchKnowledge (internal MIN_RELEVANCE=0.3 floor),
        // exactly what RetrievalService.search receives as its initial set.
        const floored = yield* fk.searchKnowledge({
          query,
          collection,
          maxResults: HCG_SEARCH_CONFIG.maxResults,
        });

        // Boundary 3 — the REAL call analyze() makes (floor again + coverage).
        const final = yield* retrieval.search(
          query,
          collection,
          HCG_SEARCH_CONFIG,
        );

        rows.push({
          query,
          raw: rawRows,
          afterFloor: floored.documents,
          final: final.documents,
        });
      }
      return rows;
    });

    const rows = await Effect.runPromise(
      program.pipe(Effect.provide(DiagRetrievalLayer)),
    );

    const unionRaw = new Set<string>();
    const unionFinal = new Set<string>();

    for (const row of rows) {
      console.log(`\n[B] query: "${row.query}"`);
      for (const [i, h] of row.raw.entries()) {
        if (h.relevance !== undefined) unionRaw.add(h.filename);
        console.log(
          `[B]   raw#${String(i + 1).padStart(2)} rel=${fmt(h.relevance)} ${h.relevance >= 0.3 ? "  " : "✗ "} ${trunc(h.filename, 55)}`,
        );
      }
      const flooredFiles = new Set(row.afterFloor.map(docKey));
      const finalFiles = new Set(row.final.map(docKey));
      for (const f of finalFiles) unionFinal.add(f);
      const coverageAdds = row.final.filter(
        (d) => !flooredFiles.has(docKey(d)),
      );
      console.log(
        `[B]   after 0.3 floor (top-${HCG_SEARCH_CONFIG.maxResults}): ${row.afterFloor.length} chunks / ${flooredFiles.size} docs | final incl. coverage: ${row.final.length} chunks / ${finalFiles.size} docs | coverage added: ${coverageAdds.length}`,
      );
    }

    console.log(
      `\n[B] UNION distinct docs — raw top-10s: ${unionRaw.size} | final (what analyze() aggregates): ${unionFinal.size}`,
    );
    console.log(`[B] final union docs: ${[...unionFinal].join(", ")}`);

    for (const row of rows) {
      perQueryFinal.set(row.query, row.final);
    }
    expect(rows).toHaveLength(RESEARCH_QUERIES.length);
  }, 600_000);

  it("Probe B′ — planQueries() → research(): per-tag doc coverage and packing stats", async () => {
    const queries = planQueries(SAMPLE_FORM_DATA);
    const tags = [...new Set(queries.map((q) => q.tag))];

    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      return yield* retrieval.research({
        collection,
        queries,
        // Mirrors analyze.ts's private RESEARCH_BUDGET_CHARS / _PER_DOC_CAP /
        // _DIVERSITY_FLOOR / _RERANK (not exported — diagnostics stay
        // decoupled from the form's internals, same as Probe B's own config).
        budget: { maxChars: 32_000 },
        perDocCap: 2,
        diversityFloor: 8,
        rerank: false,
      });
    });

    const research = await Effect.runPromise(
      program.pipe(Effect.provide(DiagRetrievalLayer)),
    );

    console.log(
      `\n[B′] planQueries: ${queries.length} tagged queries across ${tags.length} tags`,
    );
    console.log(
      `[B′] research stats: candidates=${research.stats.candidates} packed=${research.stats.packed} distinctDocs=${research.stats.distinctDocs} truncatedCandidates=${research.stats.truncatedCandidates} | brief=${research.brief.length} chars`,
    );
    for (const tag of tags) {
      const docs = new Set(
        research.sources.filter((s) => s.tags.includes(tag)).map(docKey),
      );
      console.log(
        `[B′]   tag=${tag.padEnd(22)} docs=${docs.size} → ${[...docs].map((f) => trunc(f, 40)).join(", ")}`,
      );
    }

    expect(research.stats.distinctDocs).toBeGreaterThanOrEqual(8);
    expect(research.brief.length).toBeLessThanOrEqual(32_000);
  }, 600_000);

  it("Probe C — real analyze(): what the model SEES vs what the report DISPLAYS", async () => {
    // Pinned to single-pass so this stays a one-brief/one-call measurement.
    // The default per-area strategy's nine sub-briefs are asserted in
    // tests/hcg-analyze.integration.test.ts.
    vi.stubEnv("HCG_ANALYSIS_STRATEGY", "single-pass");
    recordedGenerations.length = 0;

    const input: AnalysisInput = {
      formData: {
        organisationName: "Diagnostic Agency",
        initiativeName: "Diag",
      },
      prompt:
        "## Form Submission Data\n\n- **organisationName**: Diagnostic Agency\n- **initiativeName**: Diagnostics initiative",
      locale: "en",
      knowledgeCollection: collection,
    };

    const result = await Effect.runPromise(
      analyze(input).pipe(
        Effect.provide(
          Layer.mergeAll(DiagRetrievalLayer, RecordingGenerationLayer),
        ),
      ),
    );

    expect(recordedGenerations).toHaveLength(1);
    const captured = recordedGenerations[0];

    // Post-fix the brief is packed, not truncated: every returned source must
    // appear verbatim in the prompt, so "displayed" and "seen" can no longer
    // diverge. Measure it rather than reconstruct it.
    const seen = result.sources.filter((d) =>
      captured.prompt.includes(d.content),
    );
    const docsAll = new Set(result.sources.map(docKey));
    const docsInBrief = new Set(seen.map(docKey));

    console.log(
      `\n[C] analyze() returned sources: ${result.sources.length} chunks / ${docsAll.size} distinct docs (this is what the report's Further Reading displays)`,
    );
    console.log(
      `[C] prompt: ${captured.prompt.length} chars | returned sources present verbatim: ${seen.length}/${result.sources.length}`,
    );
    console.log(
      `[C] distinct docs the MODEL sees: ${docsInBrief.size} → ${[...docsInBrief].map((f) => trunc(f, 45)).join(", ")}`,
    );
    console.log(
      `[C] per-doc chunk share of returned sources: ${[...docsAll]
        .map(
          (f) =>
            `${trunc(f, 35)}=${result.sources.filter((d) => docKey(d) === f).length}`,
        )
        .join(", ")}`,
    );

    // Root-cause record: the PRE-FIX dedup key (title + first 80 chars of
    // content) collapsing >1 DISTINCT chunk across the same seven searches.
    // The key is gone from analyze(); the measurement stays as the evidence
    // that motivated removing it.
    const byKey = new Map<string, Set<string>>();
    for (const docs of perQueryFinal.values()) {
      for (const d of docs) {
        const key = `${d.title}:${d.content.slice(0, 80)}`;
        const set = byKey.get(key) ?? new Set<string>();
        set.add(d.content);
        byKey.set(key, set);
      }
    }
    const collapsed = [...byKey.entries()].filter(([, v]) => v.size > 1);
    console.log(
      `[C] dedup-key collisions (distinct chunks sharing one 80-char key): ${collapsed.length}`,
    );
    for (const [key, contents] of collapsed.slice(0, 10)) {
      console.log(
        `[C]   ${contents.size} chunks collapsed under: ${trunc(key, 90)}`,
      );
    }

    expect(captured.prompt).toContain("## Research Context");
    expect(seen).toHaveLength(result.sources.length);
  }, 600_000);

  it("Probe C′ — real analyze() PER-AREA (default): docs the model sees per generation call", async () => {
    // No env stub — the default strategy. afterEach already cleared Probe
    // C's "single-pass" stub, so this exercises the other branch of analyze().
    recordedGenerations.length = 0;

    const input: AnalysisInput = {
      formData: SAMPLE_FORM_DATA,
      prompt: SAMPLE_PROMPT,
      locale: "en",
      knowledgeCollection: collection,
    };

    const result = await Effect.runPromise(
      analyze(input).pipe(
        Effect.provide(
          Layer.mergeAll(DiagRetrievalLayer, RecordingGenerationLayer),
        ),
      ),
    );

    expect(recordedGenerations).toHaveLength(9); // 8 per-principle + 1 synthesis
    const docsAll = new Set(result.sources.map(docKey));
    console.log(
      `\n[C′] per-area analyze(): 9 generation calls | returned sources: ${result.sources.length} chunks / ${docsAll.size} distinct docs`,
    );

    // Extract the research-context slot the per-area prompt template injects
    // for this principle (everything between the header marker and the
    // verbatim input.prompt that follows it) — a stronger check than "the
    // whole prompt is non-empty" (always true: the boilerplate instruction
    // text is unconditional), it catches a tag mismatch silently falling
    // through the `research.briefByTag[tag] ?? ""` in analyze.ts.
    const contextMarker = "(background material — summarise, never quote)\n\n";
    for (const [i, principle] of HCG_PRINCIPLES.entries()) {
      const call = recordedGenerations[i];
      const markerIdx = call.prompt.indexOf(contextMarker);
      const promptIdx = call.prompt.indexOf(input.prompt);
      // Both markers must be found — a -1 from either would silently slice
      // from the wrong position instead of failing loudly.
      expect(markerIdx).toBeGreaterThanOrEqual(0);
      expect(promptIdx).toBeGreaterThanOrEqual(0);
      const researchContext = call.prompt
        .slice(markerIdx + contextMarker.length, promptIdx)
        .trim();
      const seenDocs = new Set(
        result.sources
          .filter((d) => call.prompt.includes(d.content))
          .map(docKey),
      );
      console.log(
        `[C′]   area#${String(i + 1)} "${trunc(principle.title, 40)}" context=${researchContext.length} chars | docs seen: ${seenDocs.size} → ${[...seenDocs].map((f) => trunc(f, 30)).join(", ")}`,
      );
      expect(researchContext.length).toBeGreaterThan(0);
    }

    const synthesisCall = recordedGenerations[8];
    console.log(`[C′]   synthesis prompt=${synthesisCall.prompt.length} chars`);
    expect(synthesisCall.prompt.length).toBeGreaterThan(0);
  }, 600_000);

  it.skipIf(!HAS_MISTRAL_KEY)(
    "Probe D — full end-to-end with real Mistral generation",
    async () => {
      const input: AnalysisInput = {
        formData: {
          organisationName: "Diagnostic Agency",
          initiativeName: "Diag",
        },
        prompt:
          "## Form Submission Data\n\n- **organisationName**: Diagnostic Agency\n- **initiativeName**: Diagnostics initiative\n- **userNeeds**: We conduct user interviews before major changes\n- **privacy**: Data minimisation is applied but not audited",
        locale: "sv",
        knowledgeCollection: collection,
      };

      const result = await Effect.runPromise(
        analyze(input).pipe(
          Effect.provide(
            Layer.mergeAll(DiagRetrievalLayer, RealGenerationLayer),
          ),
        ),
      );

      const docs = new Set(result.sources.map(docKey));
      console.log(
        `\n[D] end-to-end OK — report areas: ${result.report.areaAssessments.length}, sources: ${result.sources.length} chunks / ${docs.size} distinct docs`,
      );
      console.log(`[D] docs: ${[...docs].join(", ")}`);
      expect(result.report.assessmentSummary).toBeDefined();
    },
    600_000,
  );
});
