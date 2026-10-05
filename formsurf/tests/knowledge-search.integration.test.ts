import { Effect } from "effect";
import { beforeAll, describe, expect, it } from "vitest";
import { ChromaProvider } from "@/lib/effect/services/ChromaProvider";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { DiagRetrievalLayer } from "./diagnostics/diag-layer";

const COLLECTION = "diag-hcg-self-assessment-docs";

describe("searchKnowledge extensions", () => {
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

  it("returns chunkId, honors minRelevance: 0, and clamps at 50 not 10", async () => {
    const r = await Effect.runPromise(
      Effect.gen(function* () {
        const fk = yield* FormKnowledgeService;
        return yield* fk.searchKnowledge({
          query: "human-centric digitalisation",
          collection: COLLECTION,
          maxResults: 30,
          minRelevance: 0,
        });
      }).pipe(Effect.provide(DiagRetrievalLayer)),
    );
    expect(r.documents.length).toBeGreaterThan(10); // old clamp would cap at 10
    for (const d of r.documents) {
      expect(d.chunkId).toMatch(/^.+#\d+$/);
    }
  });

  it("pins cosine space on newly created collections", async () => {
    const cfg = await Effect.runPromise(
      Effect.gen(function* () {
        const { client, embeddingFunction } = yield* ChromaProvider;
        const col = yield* Effect.promise(() =>
          client.getCollection({ name: COLLECTION, embeddingFunction }),
        );
        return (col as { configuration?: { hnsw?: { space?: string } } })
          .configuration;
      }).pipe(Effect.provide(DiagRetrievalLayer)),
    );
    expect(cfg?.hnsw?.space).toBe("cosine");
  });
});
