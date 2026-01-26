/**
 * Search knowledge tool definition.
 *
 * Allows the AI to search the ChromaDB knowledge base (RAG) for
 * contextual information to help users fill out forms.
 *
 * Uses the chromadb client directly with OpenAI embeddings.
 */

import { z } from 'zod';
import { tool } from 'ai';

import { getCollection } from '@/lib/chroma/client';

// =============================================================================
// Tool Schema
// =============================================================================

const searchKnowledgeSchema = z.object({
  query: z.string().describe('Search query for the knowledge base'),
  collection: z.string().describe('Name of the knowledge collection to search'),
  maxResults: z.number().optional().default(3).describe('Maximum results to return (1-10)'),
});

// =============================================================================
// Tool Definition
// =============================================================================

/**
 * Tool for searching the ChromaDB knowledge base (RAG).
 *
 * This tool is executed server-side during AI streaming.
 * It queries ChromaDB for relevant documents based on semantic similarity.
 */
export const searchKnowledgeTool = tool({
  description:
    'Search the knowledge base for relevant information to help the user. ' +
    'Use the collection specified in your instructions.',
  inputSchema: searchKnowledgeSchema,
  execute: async (input) => {
    try {
      const collection = await getCollection(input.collection);
      
      const results = await collection.query({
        queryTexts: [input.query],
        nResults: Math.min(input.maxResults ?? 3, 10),
      });

      // Transform results into AI-friendly format
      const documents = (results.documents[0] ?? []).map((doc, i) => ({
        content: doc,
        source: results.metadatas?.[0]?.[i]?.source as string | undefined,
        title: results.metadatas?.[0]?.[i]?.title as string | undefined,
        relevance: results.distances?.[0]?.[i] 
          ? 1 - (results.distances[0][i] ?? 0) 
          : undefined,
      }));

      return {
        action: 'knowledgeResult' as const,
        query: input.query,
        collection: input.collection,
        documents,
        message:
          documents.length > 0
            ? `Found ${documents.length} relevant document(s)`
            : 'No relevant documents found',
      };
    } catch (error) {
      console.error('ChromaDB query error:', error);

      // Graceful fallback
      return {
        action: 'knowledgeResult' as const,
        query: input.query,
        collection: input.collection,
        documents: [],
        error:
          error instanceof Error
            ? error.message
            : 'Knowledge base is temporarily unavailable',
      };
    }
  },
});
