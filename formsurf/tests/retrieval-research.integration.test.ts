/**
 * Integration tests for RetrievalService.research().
 *
 * Reuses the ingested `diag-hcg-self-assessment-docs` collection from
 * Task 2's beforeAll pattern (real ChromaDB, real Mistral embeddings/rerank).
 */
import { Effect } from "effect";
import { beforeAll, describe, expect, it } from "vitest";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";
import { DiagRetrievalLayer } from "./diagnostics/diag-layer";

const COLLECTION = "diag-hcg-self-assessment-docs";

describe("RetrievalService.research", () => {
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

  it("packs a diversified, honest, budgeted brief", async () => {
    const out = await Effect.runPromise(
      Effect.gen(function* () {
        const retrieval = yield* RetrievalService;
        return yield* retrieval.research({
          collection: COLLECTION,
          queries: [
            {
              text: "proactive anticipatory governance foresight",
              tag: "sections.prompt-7",
            },
            {
              text: "privacy transparency data minimisation",
              tag: "sections.prompt-8",
            },
            {
              text: "human-centric digitalisation Nordic compass",
              tag: "background",
            },
          ],
          budget: { maxChars: 12_000 },
          diversityFloor: 6,
        });
      }).pipe(Effect.provide(DiagRetrievalLayer)),
    );
    expect(out.brief.length).toBeLessThanOrEqual(12_000);
    expect(out.stats.distinctDocs).toBeGreaterThanOrEqual(6); // hard floor
    for (const s of out.sources) expect(out.brief).toContain(s.content); // honesty
    expect(new Set(out.sources.map((s) => s.index)).size).toBe(
      out.sources.length,
    ); // indexes unique
    for (const s of out.sources) expect(s.tags.length).toBeGreaterThan(0); // every source attributed
    expect(Object.keys(out.briefByTag).sort()).toEqual([
      "background",
      "sections.prompt-7",
      "sections.prompt-8",
    ]);
    const foresight = out.sources.filter((s) =>
      s.tags.includes("sections.prompt-7"),
    );
    // All hcg-self-assessment "fremsyn" docs carry a `source:` frontmatter
    // link, so they are mediaType "url" (not "file") post the already-merged
    // "accept source: frontmatter as url" fix — chunkId (always filename-based,
    // regardless of mediaType) is the mediaType-agnostic way to identify them.
    expect(foresight.some((s) => s.chunkId?.includes("fremsyn"))).toBe(true);
  });
});
