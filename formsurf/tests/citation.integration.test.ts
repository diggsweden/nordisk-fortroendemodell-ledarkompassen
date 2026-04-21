/**
 * Integration tests for CitationService.
 *
 * No external dependencies — tests pure citation logic.
 */
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { CitationService } from "@/lib/effect/services/CitationService";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";

const testLayer = CitationService.Default;

const mockSources: SourceDocument[] = [
  {
    index: 0,
    content: "EU AI Act content",
    title: "EU AI Act",
    mediaType: "url",
    url: "https://example.com/eu-ai-act",
  },
  {
    index: 1,
    content: "GDPR content",
    title: "GDPR Basics",
    mediaType: "file",
    filename: "gdpr.md",
  },
];

describe("CitationService", () => {
  it("validates correct citation indexes", async () => {
    const report = {
      section: {
        citations: [{ indexes: [0, 1], reasoning: "Both sources apply" }],
      },
    };

    const program = Effect.gen(function* () {
      const service = yield* CitationService;
      const result = yield* service.validateCitations(report, mockSources);
      expect(result.valid).toBe(true);
      expect(result.invalidIndexes).toHaveLength(0);
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("reports invalid citation indexes", async () => {
    const report = {
      section: {
        citations: [{ indexes: [0, 5, 99], reasoning: "Bad refs" }],
      },
    };

    const program = Effect.gen(function* () {
      const service = yield* CitationService;
      // validateCitations fails with CitationValidationError for invalid indexes
      const result = yield* service.validateCitations(report, mockSources).pipe(
        Effect.catchTag("CitationValidationError", (e) =>
          Effect.succeed({
            valid: false,
            invalidIndexes: e.invalidIndexes,
          }),
        ),
      );

      expect(result.valid).toBe(false);
      expect(result.invalidIndexes).toContain(5);
      expect(result.invalidIndexes).toContain(99);
      expect(result.invalidIndexes).not.toContain(0);
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("handles deeply nested citations", async () => {
    const report = {
      areas: [
        {
          name: "Compliance",
          citations: [{ indexes: [0], reasoning: "Source 0" }],
          recommendations: [
            {
              title: "Fix it",
              citations: [{ indexes: [1], reasoning: "Source 1" }],
            },
          ],
        },
      ],
    };

    const program = Effect.gen(function* () {
      const service = yield* CitationService;
      const result = yield* service.validateCitations(report, mockSources);
      expect(result.valid).toBe(true);
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("collectSources deduplicates and re-indexes", async () => {
    const program = Effect.gen(function* () {
      const service = yield* CitationService;
      const sources = service.collectSources([
        { documents: [mockSources[0], mockSources[1]] },
        { documents: [mockSources[0]] }, // duplicate
        {
          documents: [
            {
              index: 99,
              content: "New content",
              title: "New Doc",
              mediaType: "file",
              filename: "new.md",
            },
          ],
        },
      ]);

      expect(sources).toHaveLength(3);
      // Re-indexed sequentially
      expect(sources[0].index).toBe(0);
      expect(sources[1].index).toBe(1);
      expect(sources[2].index).toBe(2);
      expect(sources[2].title).toBe("New Doc");
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });
});
