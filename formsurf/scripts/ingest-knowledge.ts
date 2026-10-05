/**
 * Knowledge ingestion script for ChromaDB.
 *
 * Reads form definitions and their knowledge files, then pushes them to
 * ChromaDB using FormKnowledgeService.
 *
 * Environment variables:
 *   CHROMA_HOST - ChromaDB hostname (default: localhost)
 *   CHROMA_PORT - ChromaDB port (default: 8000)
 *   CHROMA_SSL  - Use HTTPS (default: false)
 *   CHROMA_AUTH_TOKEN - Bearer token for auth (optional)
 *
 * Usage:
 *   pnpm ingest
 *   CHROMA_HOST=chroma.internal CHROMA_PORT=8000 pnpm ingest
 */

import "./setup-env";
import { Console, Effect, Layer } from "effect";

import {
  ChromaConnectionError,
  IngestionError,
} from "../src/lib/effect/errors";
import { AIProviderConfigLayer } from "../src/lib/effect/services/AIProviderConfig";
import { ChromaProvider } from "../src/lib/effect/services/ChromaProvider";
import { FormKnowledgeService } from "../src/lib/effect/services/FormKnowledgeService";

// =============================================================================
// Main Program
// =============================================================================

const main = Effect.gen(function* () {
  const fk = yield* FormKnowledgeService;

  // Health check
  const healthy = yield* fk.checkHealth();
  if (!healthy) {
    yield* Console.error("ERROR: ChromaDB not available");
    return yield* new ChromaConnectionError({ url: "configured URL" });
  }

  // Ingest all forms
  const summary = yield* fk.ingestAllForms();

  yield* Console.log(
    `\nDone: ${String(summary.succeeded)} succeeded, ${String(summary.failed)} failed`,
  );

  if (summary.failed > 0) {
    return yield* new IngestionError(summary);
  }
});

// =============================================================================
// Entry Point
// =============================================================================

const IngestLayer = FormKnowledgeService.layer.pipe(
  Layer.provide(ChromaProvider.layer),
  Layer.provide(AIProviderConfigLayer),
);

// Effect 4 keeps the process alive until the fiber settles; a failure rejects
// and exits non-zero.
await Effect.runPromise(main.pipe(Effect.provide(IngestLayer)));
