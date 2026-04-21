/**
 * Configurable retrieval service for knowledge base operations.
 *
 * Wraps FormKnowledgeService with higher-level strategies:
 * - Coverage-aware retrieval (ensure all source docs represented)
 * - Re-ranking via Mistral rerank API
 * - Document browsing (listDocuments, searchByDocument, getDocumentOutline)
 *
 * Used by both chat (lightweight config) and analysis (heavy config).
 *
 * Dependencies: FormKnowledgeService
 */
import "server-only";

import { Effect } from "effect";

import { AIError, type NotFoundError } from "../errors";
import type {
  DocumentInfo,
  DocumentOutline,
  RetrievalConfig,
} from "./analysis-types";
import type { SearchResult, SourceDocument } from "./FormKnowledgeService";
import { FormKnowledgeService } from "./FormKnowledgeService";

// =============================================================================
// Configuration
// =============================================================================

const DEFAULT_MAX_RESULTS = 5;
const DEFAULT_MIN_RELEVANCE = 0.3;
const RERANK_OVER_RETRIEVE_FACTOR = 4;

// =============================================================================
// Mistral Rerank
// =============================================================================

/**
 * Call Mistral's rerank API directly.
 * The @ai-sdk/mistral provider does not expose reranking,
 * so we call the REST API.
 */
function mistralRerank(
  query: string,
  documents: string[],
  topK: number,
): Effect.Effect<number[], AIError> {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) {
    return Effect.fail(
      new AIError({
        cause: null,
        message: "MISTRAL_API_KEY required for reranking",
        provider: "mistral",
      }),
    );
  }

  return Effect.tryPromise({
    try: async () => {
      const response = await fetch("https://api.mistral.ai/v1/rerank", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "mistral-rerank-latest",
          query,
          documents,
          top_k: topK,
        }),
      });

      if (!response.ok) {
        throw new Error(
          `Mistral rerank failed: ${String(response.status)} ${response.statusText}`,
        );
      }

      const data = (await response.json()) as {
        results: Array<{ index: number; relevance_score: number }>;
      };

      return data.results
        .sort((a, b) => b.relevance_score - a.relevance_score)
        .map((r) => r.index);
    },
    catch: (cause) =>
      new AIError({
        cause,
        message:
          cause instanceof Error ? cause.message : "Mistral rerank failed",
        provider: "mistral",
        retryable: true,
      }),
  });
}

// =============================================================================
// RetrievalService
// =============================================================================

export class RetrievalService extends Effect.Service<RetrievalService>()(
  "RetrievalService",
  {
    effect: Effect.gen(function* () {
      const knowledge = yield* FormKnowledgeService;

      const search = (
        query: string,
        collection: string,
        config?: RetrievalConfig,
      ): Effect.Effect<
        SearchResult,
        | import("../errors").ChromaConnectionError
        | import("../errors").ChromaQueryError
        | AIError
      > =>
        Effect.gen(function* () {
          const maxResults = config?.maxResults ?? DEFAULT_MAX_RESULTS;
          const minRelevance = config?.minRelevance ?? DEFAULT_MIN_RELEVANCE;
          const shouldRerank = config?.rerank === true;
          const shouldCover = config?.coverage === "best-effort";

          const retrieveCount = shouldRerank
            ? maxResults * RERANK_OVER_RETRIEVE_FACTOR
            : maxResults;

          const initialResult = yield* knowledge.searchKnowledge({
            query,
            collection,
            maxResults: retrieveCount,
          });

          let documents = [...initialResult.documents];

          if (shouldRerank && documents.length > 1) {
            const contents = documents.map((d) => d.content);
            const rankedIndexes = yield* mistralRerank(
              query,
              contents,
              maxResults,
            );
            const reranked: SourceDocument[] = [];
            for (const idx of rankedIndexes) {
              if (idx < documents.length) {
                reranked.push(documents[idx]);
              }
            }
            documents = reranked;
          }

          documents = documents.filter(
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
            attributes: { collection, rerank: config?.rerank ?? false },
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
        listDocuments,
        searchByDocument,
        getDocumentOutline,
      };
    }),
  },
) {}
