/**
 * AI SDK tool definitions for the research agent.
 *
 * Wraps RetrievalService methods as tools that can be passed to
 * ToolLoopAgent for agentic knowledge base exploration.
 */
import { tool } from "ai";
import type { Effect } from "effect";
import { z } from "zod";

import type {
  DocumentInfo,
  DocumentOutline,
  RetrievalConfig,
} from "@/lib/effect/services/analysis-types";
import type { SearchResult } from "@/lib/effect/services/FormKnowledgeService";

/**
 * Interface for retrieval methods needed by research tools.
 */
type RetrievalMethods = {
  search: (
    query: string,
    collection: string,
    config?: RetrievalConfig,
  ) => Effect.Effect<SearchResult, unknown>;
  listDocuments: (collection: string) => Effect.Effect<DocumentInfo[], unknown>;
  searchByDocument: (
    query: string,
    collection: string,
    filename: string,
    config?: RetrievalConfig,
  ) => Effect.Effect<SearchResult, unknown>;
  getDocumentOutline: (
    formId: string,
    filename: string,
  ) => Effect.Effect<DocumentOutline, unknown>;
};

/**
 * Create the tool set for the research agent.
 */
export function createResearchTools(
  retrieval: RetrievalMethods,
  collection: string,
  formId: string,
  config: RetrievalConfig | undefined,
  runEffect: <A>(effect: Effect.Effect<A, unknown>) => Promise<A>,
) {
  return {
    semanticSearch: tool({
      description:
        "Search the knowledge base by meaning. Use this to find information about a topic.",
      inputSchema: z.object({
        query: z
          .string()
          .describe("The search query — be specific about what you need"),
      }),
      execute: async ({ query }) => {
        const result = await runEffect(
          retrieval.search(query, collection, config),
        );
        return {
          documents: result.documents.map((d) => ({
            index: d.index,
            title: d.title,
            content: d.content,
            relevance: d.relevance,
          })),
        };
      },
    }),

    listDocuments: tool({
      description:
        "List all documents in the knowledge base. Use this first to understand what sources are available.",
      inputSchema: z.object({}),
      execute: async () => {
        const docs = await runEffect(retrieval.listDocuments(collection));
        return { documents: docs };
      },
    }),

    searchByDocument: tool({
      description:
        "Search within a specific document by filename. Use this to drill into a particular source.",
      inputSchema: z.object({
        query: z.string().describe("What to search for within the document"),
        filename: z
          .string()
          .describe("The filename of the document to search within"),
      }),
      execute: async ({ query, filename }) => {
        const result = await runEffect(
          retrieval.searchByDocument(query, collection, filename, config),
        );
        return {
          documents: result.documents.map((d) => ({
            index: d.index,
            title: d.title,
            content: d.content,
          })),
        };
      },
    }),

    getDocumentOutline: tool({
      description:
        "Get the heading structure of a document. Use this to understand what a document covers before searching it.",
      inputSchema: z.object({
        filename: z
          .string()
          .describe("The filename of the document to outline"),
      }),
      execute: async ({ filename }) => {
        const outline = await runEffect(
          retrieval.getDocumentOutline(formId, filename),
        );
        return outline;
      },
    }),
  };
}
