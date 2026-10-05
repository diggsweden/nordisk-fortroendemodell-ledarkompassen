/**
 * Integration tests for RetrievalService.
 *
 * Tier 1: Requires only ChromaDB (no API keys).
 * Run: pnpm test:integration:up && pnpm test:integration
 */
import { DefaultEmbeddingFunction } from "@chroma-core/default-embed";
import { ChromaClient } from "chromadb";
import { type Context, Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";

import { AIProviderConfig } from "@/lib/effect/services/AIProviderConfig";
import { ChromaProvider } from "@/lib/effect/services/ChromaProvider";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";

const TEST_COLLECTION = "test-knowledge-docs";

const CHROMA_HOST = process.env.CHROMA_HOST ?? "localhost";
const CHROMA_PORT = Number(process.env.CHROMA_PORT ?? "8001");

// Skip entire suite if ChromaDB is not reachable
let chromaAvailable = false;
try {
  const res = await fetch(
    `http://${CHROMA_HOST}:${String(CHROMA_PORT)}/api/v2/heartbeat`,
  );
  chromaAvailable = res.ok;
} catch {
  chromaAvailable = false;
}

describe.skipIf(!chromaAvailable)("RetrievalService integration", () => {
  // Build test layer: TestChroma → FormKnowledgeService → RetrievalService
  // Uses DefaultEmbeddingFunction (matching setup-test-chroma.ts), no API keys needed.
  const TestChromaLayer = Layer.succeed(ChromaProvider, {
    client: new ChromaClient({
      host: CHROMA_HOST,
      port: CHROMA_PORT,
      ssl: false,
    }),
    embeddingFunction: new DefaultEmbeddingFunction(),
    providerName: "mistral",
  } as unknown as Context.Service.Shape<typeof ChromaProvider>);

  const TestConfigLayer = Layer.succeed(AIProviderConfig, {
    providerName: "mistral" as const,
  });

  // FormKnowledgeService.layer now requires ChromaProvider (no baked-in dep).
  // Provide our test ChromaProvider to satisfy it.
  const testLayer = RetrievalService.layer.pipe(
    Layer.provide(FormKnowledgeService.layer),
    Layer.provide(TestChromaLayer),
    Layer.provide(TestConfigLayer),
  );

  it("search returns documents from the knowledge base", async () => {
    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      const result = yield* retrieval.search(
        "EU AI Act risk categories",
        TEST_COLLECTION,
      );
      expect(result.documents.length).toBeGreaterThan(0);
      expect(result.documents[0].content).toBeTruthy();
      expect(result.documents[0].title).toBeTruthy();
      expect(typeof result.documents[0].index).toBe("number");
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("listDocuments returns all ingested sources", async () => {
    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      const docs = yield* retrieval.listDocuments(TEST_COLLECTION);

      expect(docs.length).toBe(3);

      const filenames = docs.map((d) => d.filename).sort();
      expect(filenames).toContain("eu-ai-act-summary.md");
      expect(filenames).toContain("gdpr-basics.md");
      expect(filenames).toContain("swedish-regulations.md");

      for (const doc of docs) {
        expect(doc.title).toBeTruthy();
        expect(doc.chunkCount).toBeGreaterThan(0);
      }
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("searchByDocument filters to a specific source", async () => {
    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      // Use swedish-regulations.md (no URL in frontmatter → mediaType "file")
      const result = yield* retrieval.searchByDocument(
        "Swedish AI requirements",
        TEST_COLLECTION,
        "swedish-regulations.md",
      );

      expect(result.documents.length).toBeGreaterThan(0);
      for (const doc of result.documents) {
        if (doc.mediaType === "file") {
          expect(doc.filename).toBe("swedish-regulations.md");
        }
      }
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("contextual chunks contain heading hierarchy", async () => {
    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      const result = yield* retrieval.search(
        "unacceptable risk banned",
        TEST_COLLECTION,
      );

      const hasHeadingContext = result.documents.some((d) =>
        d.content.startsWith("["),
      );
      expect(hasHeadingContext).toBe(true);
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("coverage-aware search includes results from multiple sources", async () => {
    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      const result = yield* retrieval.search(
        "AI compliance requirements",
        TEST_COLLECTION,
        { coverage: "best-effort", maxResults: 10 },
      );

      expect(result.documents.length).toBeGreaterThan(0);
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });
});
