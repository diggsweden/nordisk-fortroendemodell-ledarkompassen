/**
 * DIAGNOSTIC — HCC "analysis uses only one source" ticket.
 *
 * TEMPORARY investigation suite, not a regression suite: it prints evidence
 * at every boundary of the analysis retrieval path and only hard-fails on
 * environment problems (ChromaDB down, ingestion produced nothing).
 *
 * Boundaries instrumented (all REAL project code, see diag-layer.ts):
 *   Probe A  ingestion state       — what is actually in the collection
 *   Probe B  retrieval per query   — raw ANN hits → relevance floor → coverage
 *   Probe C  brief assembly        — real analyze() with a recording probe at
 *                                    the LLM boundary: what the model SEES vs
 *                                    what the report DISPLAYS as sources
 *   Probe D  full end-to-end       — real Mistral generation (needs API key)
 *
 * Run:
 *   docker compose up -d chroma
 *   pnpm -C formsurf exec vitest run --config vitest.integration.config.ts \
 *     tests/diagnostics/hcg-source-coverage.integration.test.ts
 */
import { Effect, Layer } from "effect";
import { beforeAll, describe, expect, it } from "vitest";

import { analyze } from "@/forms/hcg-self-assessment/analyze";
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
  DiagRetrievalLayer,
  HAS_MISTRAL_KEY,
  RealGenerationLayer,
  RecordingGenerationLayer,
  recordedGenerations,
} from "./diag-layer";

const FORM_ID = "hcg-self-assessment";

// Copied VERBATIM from src/forms/hcg-self-assessment/analyze.ts:40-48 and
// :155-158 (not exported there). If analyze.ts changes, re-sync these.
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
const MAX_BRIEF_CHARS = 8000; // analyze.ts:34

const docKey = (d: SourceDocument) =>
  d.mediaType === "file" ? d.filename : (d.url ?? d.title);

const fmt = (n: number | undefined) =>
  n === undefined ? "  n/a" : n.toFixed(3).padStart(6);

const trunc = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, n - 1)}…` : s;

describe("HCC source-coverage diagnostics", () => {
  const collection = getKnowledgeCollection(FORM_ID);

  // Shared across probes (vitest runs `it`s in this file sequentially).
  const perQueryFinal = new Map<string, SourceDocument[]>();

  beforeAll(async () => {
    expect(
      process.env.CHROMA_COLLECTION_PREFIX,
      "diagnostics must run namespaced — set CHROMA_COLLECTION_PREFIX=diag- in formsurf/.env.test",
    ).toBe("diag-");

    const program = Effect.gen(function* () {
      const fk = yield* FormKnowledgeService;
      const healthy = yield* fk.checkHealth();
      if (!healthy) {
        return yield* Effect.dieMessage(
          "ChromaDB unreachable — run: docker compose up -d chroma",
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
  }, 300_000);

  it("Probe B — per-query: raw ANN hits → relevance floor → coverage pass", async () => {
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
        afterFloor: SourceDocument[];
        final: SourceDocument[];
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

  it("Probe C — real analyze(): what the model SEES vs what the report DISPLAYS", async () => {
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

    // Reconstruct the brief entries exactly as analyze.ts:177-179 builds them.
    const entries = result.sources.map((d) => `[${d.title}]: ${d.content}`);
    const joined = entries.join("\n\n");

    // Cumulative offsets → which sources actually fit inside the 8000-char cap.
    let offset = 0;
    let fullyIn = 0;
    let partiallyIn = 0;
    const docsInBrief = new Set<string>();
    const docsAll = new Set<string>();
    result.sources.forEach((d, i) => {
      const start = offset;
      const end = offset + entries[i].length;
      offset = end + 2; // "\n\n"
      docsAll.add(docKey(d));
      if (end <= MAX_BRIEF_CHARS) {
        fullyIn++;
        docsInBrief.add(docKey(d));
      } else if (start < MAX_BRIEF_CHARS) {
        partiallyIn++;
        docsInBrief.add(docKey(d));
      }
    });

    const truncated = joined.length > MAX_BRIEF_CHARS;
    console.log(
      `\n[C] analyze() returned sources: ${result.sources.length} chunks / ${docsAll.size} distinct docs (this is what the report's Further Reading displays)`,
    );
    console.log(
      `[C] brief: ${joined.length} chars ${truncated ? `→ TRUNCATED to ${MAX_BRIEF_CHARS}` : "(fits)"} | chunks fully in: ${fullyIn}, cut mid-chunk: ${partiallyIn}, dropped: ${result.sources.length - fullyIn - partiallyIn}`,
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

    // Dedup-collapse evidence: 80-char keys that swallowed >1 DISTINCT chunk
    // across the same seven searches (analyze.ts:169).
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

    // Sanity: captured prompt embeds the brief analyze() built.
    expect(captured.prompt).toContain("## Research Context");
    expect(captured.prompt.length).toBeGreaterThan(0);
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
