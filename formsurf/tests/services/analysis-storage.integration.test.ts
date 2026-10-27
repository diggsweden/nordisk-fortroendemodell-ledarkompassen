/**
 * Integration tests for AnalysisStorageService.
 *
 * Tier 1: Requires Valkey (Docker).
 * Proves: store analysis report → retrieve by UUID works against real Valkey.
 */
import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";

import { checkValkey } from "../helpers/env";
import { StorageServicesLayer } from "../helpers/live-layer";

const valkeyAvailable = await checkValkey();

describe.skipIf(!valkeyAvailable)("AnalysisStorageService integration", () => {
  const layer = StorageServicesLayer;

  it("store returns a UUID and get retrieves the report", async () => {
    const program = Effect.gen(function* () {
      const uuid = yield* AnalysisStorageService.use((service) =>
        service.store({
          formId: "ai-risk-assessment",
          report: { summary: "Test report content", score: 42 },
          sources: [],
        }),
      );

      expect(uuid).toBeTruthy();
      expect(typeof uuid).toBe("string");

      const stored = yield* AnalysisStorageService.use((service) =>
        service.get(uuid),
      );

      expect(stored.uuid).toBe(uuid);
      expect(stored.formId).toBe("ai-risk-assessment");
      expect(stored.report).toEqual({
        summary: "Test report content",
        score: 42,
      });
      expect(stored.sources).toEqual([]);
      expect(stored.createdAt).toBeTruthy();
    });

    await Effect.runPromise(program.pipe(Effect.provide(layer)));
  });

  it("get returns NotFoundError for unknown UUID", async () => {
    const program = AnalysisStorageService.use((service) =>
      service.get("00000000-0000-0000-0000-000000000000"),
    );

    const exit = await Effect.runPromiseExit(
      program.pipe(Effect.provide(layer)),
    );

    expect(Exit.isFailure(exit)).toBe(true);
  });
});
