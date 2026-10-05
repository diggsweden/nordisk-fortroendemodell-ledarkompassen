/**
 * RAG smoke test — query the HCG knowledge collection with a few sample
 * queries and print the top hits.
 *
 * Usage: node --import ./scripts/cli-hooks.mjs scripts/smoke-rag.ts
 */
import "./setup-env";
import { Console, Effect, Layer } from "effect";

import { AIProviderConfigLayer } from "../src/lib/effect/services/AIProviderConfig";
import { ChromaProvider } from "../src/lib/effect/services/ChromaProvider";
import { FormKnowledgeService } from "../src/lib/effect/services/FormKnowledgeService";

const COLLECTION = "hcg-self-assessment-docs";

const QUERIES = [
  "What is human-centred design and how does it differ from user-centred design?",
  "Hur jobbar man med drivkraftanalys och fremtidsscenarios?",
  "Sources of digital fragmentation in EU public services",
  "What rights does the European Declaration on Digital Rights give citizens?",
  "DIGGs strategiska prioriteringar för digitaliseringspolitiken",
];

const main = Effect.gen(function* () {
  const fk = yield* FormKnowledgeService;

  for (const q of QUERIES) {
    yield* Console.log(`\n${"=".repeat(80)}\nQUERY: ${q}\n${"=".repeat(80)}`);

    const result = yield* fk.searchKnowledge({
      collection: COLLECTION,
      query: q,
      maxResults: 5,
    });

    for (const doc of result.documents) {
      const snippet = doc.content.replace(/\s+/g, " ").slice(0, 200);
      const relevance =
        doc.relevance !== undefined ? doc.relevance.toFixed(3) : "?";
      yield* Console.log(`  ${relevance}  ${doc.title}`);
      yield* Console.log(`         "${snippet}…"`);
    }
  }
});

const Layer_ = FormKnowledgeService.layer.pipe(
  Layer.provideMerge(ChromaProvider.layer),
  Layer.provide(AIProviderConfigLayer),
);

// Effect 4 keeps the process alive until the fiber settles; a failure rejects
// and exits non-zero.
await Effect.runPromise(main.pipe(Effect.provide(Layer_)));
