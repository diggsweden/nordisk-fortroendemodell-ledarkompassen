/**
 * Configurable retrieval service for knowledge base operations.
 *
 * Wraps FormKnowledgeService with higher-level strategies:
 * - Coverage-aware retrieval (ensure all source docs represented)
 * - Document browsing (listDocuments, searchByDocument, getDocumentOutline)
 *
 * Used by both chat (lightweight config) and analysis (heavy config).
 *
 * Dependencies: FormKnowledgeService
 */
import "server-only";

import { Context, Effect, Layer } from "effect";

import type { NotFoundError } from "../errors";
import type {
  ConsumedSource,
  DocumentInfo,
  DocumentOutline,
  ResearchOutput,
  ResearchQuery,
  RetrievalConfig,
} from "./analysis-types";
import type { SearchResult, SourceDocument } from "./FormKnowledgeService";
import { FormKnowledgeService } from "./FormKnowledgeService";
import { fuseRankings, packBrief, type RankedChunk } from "./retrieval-packing";

// =============================================================================
// Configuration
// =============================================================================

const DEFAULT_MAX_RESULTS = 5;
const DEFAULT_MIN_RELEVANCE = 0.3;

// =============================================================================
// RetrievalService
// =============================================================================

export class RetrievalService extends Context.Service<RetrievalService>()(
  "RetrievalService",
  {
    make: Effect.gen(function* () {
      const knowledge = yield* FormKnowledgeService;

      const search = (
        query: string,
        collection: string,
        config?: RetrievalConfig,
      ): Effect.Effect<
        SearchResult,
        | import("../errors").ChromaConnectionError
        | import("../errors").ChromaQueryError
      > =>
        Effect.gen(function* () {
          const maxResults = config?.maxResults ?? DEFAULT_MAX_RESULTS;
          const minRelevance = config?.minRelevance ?? DEFAULT_MIN_RELEVANCE;
          const shouldCover = config?.coverage === "best-effort";

          const initialResult = yield* knowledge.searchKnowledge({
            query,
            collection,
            maxResults,
          });

          const documents = initialResult.documents.filter(
            (d) => d.relevance === undefined || d.relevance >= minRelevance,
          );

          if (shouldCover) {
            const representedFiles = new Set(
              documents.map((d) =>
                d.mediaType === "file" ? d.filename : d.url,
              ),
            );

            const allDocs = yield* knowledge.listDocuments(collection);
            const missingFiles = allDocs.filter(
              (d) => !representedFiles.has(d.filename),
            );

            for (const missing of missingFiles) {
              // Use ChromaDB-level filename filter
              const coverageResult = yield* knowledge.searchKnowledge({
                query,
                collection,
                maxResults: 1,
                filename: missing.filename,
              });

              for (const doc of coverageResult.documents) {
                if (
                  doc.relevance === undefined ||
                  doc.relevance >= minRelevance
                ) {
                  documents.push(doc);
                }
              }
            }
          }

          const indexed = documents.map((d, i) => ({ ...d, index: i }));

          return {
            query,
            collection,
            documents: indexed,
          };
        }).pipe(
          Effect.withSpan("retrieval.search", {
            attributes: { collection },
          }),
        );

      /**
       * Analysis-grade retrieval primitive: runs tagged queries in parallel,
       * RRF-fuses each tag's results, then
       * budget-packs a cross-tag brief with a global diversity floor.
       *
       * Tag values flow into the packer's internal per-(tag,doc) cap key as
       * `${tag} ${docKey}` (space-joined) — tags MUST NOT contain spaces.
       */
      const research = (params: {
        collection: string;
        queries: readonly ResearchQuery[];
        budget: { maxChars: number };
        perDocCap?: number;
        diversityFloor?: number;
      }): Effect.Effect<
        ResearchOutput,
        | import("../errors").ChromaConnectionError
        | import("../errors").ChromaQueryError
      > =>
        Effect.gen(function* () {
          const { collection, queries, budget } = params;
          const perDocCap = params.perDocCap ?? 2;
          const diversityFloor = params.diversityFloor ?? 8;

          const perQueryResults = yield* Effect.all(
            queries.map((q) =>
              knowledge.searchKnowledge({
                query: q.text,
                collection,
                maxResults: 20,
                minRelevance: 0,
              }),
            ),
            { concurrency: queries.length },
          );

          // Group each query's result list by tag,
          // preserving first-occurrence tag order for the packer's
          // round-robin fairness.
          const listsByTag = new Map<string, ReadonlyArray<SourceDocument>[]>();
          queries.forEach((q, i) => {
            const lists = listsByTag.get(q.tag) ?? [];
            lists.push(perQueryResults[i].documents);
            listsByTag.set(q.tag, lists);
          });

          const rankedByTag: Record<string, RankedChunk[]> = {};
          for (const [tag, lists] of listsByTag) {
            rankedByTag[tag] = fuseRankings(lists);
          }

          const packResult = packBrief({
            rankedByTag,
            maxChars: budget.maxChars,
            perDocCap,
            diversityFloor,
          });

          const sources: ConsumedSource[] = packResult.packed.map((p, i) => ({
            ...p.chunk.doc,
            index: i,
            tags: p.tags,
          }));

          yield* Effect.annotateCurrentSpan({ ...packResult.stats });
          yield* Effect.log(
            `retrieval.research: candidates=${String(packResult.stats.candidates)} packed=${String(packResult.stats.packed)} distinctDocs=${String(packResult.stats.distinctDocs)} truncatedCandidates=${String(packResult.stats.truncatedCandidates)}`,
          );

          return {
            brief: packResult.brief,
            briefByTag: packResult.briefByTag,
            sources,
            stats: packResult.stats,
          };
        }).pipe(
          Effect.withSpan("retrieval.research", {
            attributes: {
              collection: params.collection,
              queries: params.queries.length,
            },
          }),
        );

      const listDocuments = (
        collection: string,
      ): Effect.Effect<
        DocumentInfo[],
        | import("../errors").ChromaConnectionError
        | import("../errors").ChromaQueryError
      > =>
        knowledge.listDocuments(collection).pipe(
          Effect.withSpan("retrieval.listDocuments", {
            attributes: { collection },
          }),
        );

      const searchByDocument = (
        query: string,
        collection: string,
        filename: string,
        config?: RetrievalConfig,
      ): Effect.Effect<
        SearchResult,
        | import("../errors").ChromaConnectionError
        | import("../errors").ChromaQueryError
      > =>
        Effect.gen(function* () {
          const maxResults = config?.maxResults ?? DEFAULT_MAX_RESULTS;
          // Use ChromaDB-level filename filter for accurate results
          const result = yield* knowledge.searchKnowledge({
            query,
            collection,
            maxResults,
            filename,
          });

          return {
            ...result,
            documents: result.documents.map((d, i) => ({
              ...d,
              index: i,
            })),
          };
        }).pipe(
          Effect.withSpan("retrieval.searchByDocument", {
            attributes: { collection, filename },
          }),
        );

      const getDocumentOutline = (
        formId: string,
        filename: string,
      ): Effect.Effect<DocumentOutline, NotFoundError> =>
        knowledge.getDocumentOutline(formId, filename).pipe(
          Effect.withSpan("retrieval.getDocumentOutline", {
            attributes: { formId, filename },
          }),
        );

      return {
        search,
        research,
        listDocuments,
        searchByDocument,
        getDocumentOutline,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
