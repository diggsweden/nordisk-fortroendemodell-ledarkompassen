/**
 * Search knowledge tool definition.
 *
 * Allows the AI to search the knowledge base (RAG).
 * Stub implementation until ChromaDB integration in M-006.
 */

import { z } from 'zod';
import { tool } from 'ai';

/**
 * Input schema for knowledge base search.
 */
const searchKnowledgeSchema = z.object({
  query: z.string().describe('Search query for the knowledge base'),
  maxResults: z.number().optional().default(3).describe('Maximum results to return'),
});

/**
 * Tool for searching the knowledge base (RAG).
 *
 * Stub implementation for M-004 - full implementation in M-006.
 * Returns placeholder results until ChromaDB integration is complete.
 */
export const searchKnowledgeTool = tool({
  description: 'Search the knowledge base for relevant information',
  inputSchema: searchKnowledgeSchema,
  execute: (input) => ({
    action: 'knowledgeResult' as const,
    query: input.query,
    documents: [], // Stub: will be populated in M-006
    message: `Knowledge base search not yet implemented. Query: "${input.query}" (max: ${String(input.maxResults)})`,
  }),
});
