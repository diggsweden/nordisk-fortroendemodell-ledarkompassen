/**
 * Citation tracking and validation service.
 *
 * Collects source documents from agent tool results and validates
 * that citation indexes in generated reports reference real sources.
 */
import "server-only";

import { Context, Effect, Layer } from "effect";

import { CitationValidationError } from "../errors";
import type { SourceDocument } from "./FormKnowledgeService";

// =============================================================================
// Types
// =============================================================================

type CitationValidationResult = {
  readonly valid: boolean;
  readonly invalidIndexes: readonly number[];
};

// =============================================================================
// CitationService
// =============================================================================

export class CitationService extends Context.Service<CitationService>()(
  "CitationService",
  {
    make: Effect.succeed({
      /**
       * Validate that all citation indexes in a report reference existing sources.
       *
       * Walks the report object tree looking for `citations` arrays with `indexes`
       * fields, and checks each index exists in the sources array.
       */
      validateCitations: (
        report: unknown,
        sources: readonly SourceDocument[],
      ): Effect.Effect<CitationValidationResult, CitationValidationError> =>
        Effect.gen(function* () {
          const sourceIndexes = new Set(sources.map((s) => s.index));
          const invalidIndexes: number[] = [];

          function findCitationIndexes(obj: unknown): void {
            if (obj === null || obj === undefined) return;
            if (Array.isArray(obj)) {
              for (const item of obj) findCitationIndexes(item);
              return;
            }
            if (typeof obj === "object") {
              const record = obj as Record<string, unknown>;
              if (Array.isArray(record.citations)) {
                for (const citation of record.citations) {
                  if (
                    citation &&
                    typeof citation === "object" &&
                    Array.isArray((citation as Record<string, unknown>).indexes)
                  ) {
                    for (const idx of (citation as Record<string, unknown>)
                      .indexes as number[]) {
                      if (!sourceIndexes.has(idx)) {
                        invalidIndexes.push(idx);
                      }
                    }
                  }
                }
              }
              for (const value of Object.values(record)) {
                findCitationIndexes(value);
              }
            }
          }

          findCitationIndexes(report);

          if (invalidIndexes.length > 0) {
            yield* Effect.logWarning("Invalid citation indexes found", {
              invalidIndexes,
              availableIndexes: Array.from(sourceIndexes),
            });
            return yield* new CitationValidationError({
              message: `Report references ${String(invalidIndexes.length)} non-existent source(s)`,
              invalidIndexes,
            });
          }

          return { valid: true, invalidIndexes: [] };
        }),

      /**
       * Collect unique source documents from multiple search results.
       * Re-indexes documents sequentially.
       */
      collectSources: (
        results: ReadonlyArray<{ documents: readonly SourceDocument[] }>,
      ): SourceDocument[] => {
        const seen = new Set<string>();
        const sources: SourceDocument[] = [];
        let index = 0;

        for (const result of results) {
          for (const doc of result.documents) {
            const key =
              doc.mediaType === "url"
                ? `url:${doc.url}`
                : `file:${doc.filename}`;
            const contentKey = `${key}:${doc.content.slice(0, 100)}`;
            if (seen.has(contentKey)) continue;
            seen.add(contentKey);
            sources.push({ ...doc, index });
            index++;
          }
        }

        return sources;
      },
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
