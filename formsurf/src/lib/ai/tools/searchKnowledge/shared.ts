/**
 * Shared schemas and types for the searchKnowledge tool.
 *
 * This file contains schemas that are used by the server tool definition.
 * Note: This is a server-only tool - no client executor needed.
 */

import { z } from "zod";

// =============================================================================
// Tool Identity
// =============================================================================

/**
 * Tool identifier - used for registry keys and type safety.
 */
export const TOOL_ID = "searchKnowledge" as const;

// =============================================================================
// Input Schema
// =============================================================================

/**
 * Input schema for knowledge search.
 */
export const inputSchema = z.object({
  query: z
    .string()
    .describe("Search query for the RAG knowledge base (ChromaDB) in English"),
});

// =============================================================================
// Context Schema
// =============================================================================

/**
 * Context schema for knowledge search - passed via experimental_context.
 */
export const contextSchema = z.object({
  knowledgeCollection: z
    .string()
    .describe("Name of the knowledge collection to search"),
  locale: z.string().describe("User's locale for URL localization"),
  /** Last citation index from server-side conversation state (optimization) */
  lastCitationIndex: z.number().optional(),
});

// =============================================================================
// Output Schema
// =============================================================================

/**
 * Source document schema - discriminated union for url vs file sources.
 * Includes index field for citation references.
 */
export const sourceDocumentSchema = z.discriminatedUnion("mediaType", [
  z.object({
    index: z.number().describe("Document index for citation reference"),
    content: z.string().describe("Content of the document"),
    title: z.string().describe("Document title"),
    mediaType: z.literal("url"),
    url: z.string().describe("External URL to the source"),
  }),
  z.object({
    index: z.number().describe("Document index for citation reference"),
    content: z.string().describe("Content of the document"),
    title: z.string().describe("Document title"),
    mediaType: z.literal("file"),
    filename: z.string().describe("Source filename"),
  }),
]);

/**
 * Output schema for knowledge search results.
 */
export const outputSchema = z.object({
  documents: z.array(sourceDocumentSchema),
});

// =============================================================================
// Type Exports
// =============================================================================

export type SearchKnowledgeInput = z.infer<typeof inputSchema>;
export type SearchKnowledgeContext = z.infer<typeof contextSchema>;
export type SourceDocument = z.infer<typeof sourceDocumentSchema>;
export type SearchKnowledgeOutput = z.infer<typeof outputSchema>;
