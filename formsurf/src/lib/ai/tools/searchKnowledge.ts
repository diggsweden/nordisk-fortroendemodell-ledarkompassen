/**
 * Search knowledge tool definition.
 *
 * Allows the AI to search the ChromaDB knowledge base (RAG) for
 * contextual information to help users fill out forms.
 *
 * Uses FormKnowledgeService with Effect for error handling and tracing.
 */

import { z } from 'zod';
import { tool } from 'ai';
import { Effect } from 'effect';

import {
  FormKnowledgeService,
  FormKnowledgeServiceLayer,
} from '@/lib/effect/services/FormKnowledgeService';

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
 *
 * Uses Effect internally for error handling, tracing, and logging.
 * Errors are caught and returned as graceful fallbacks.
 */
export const searchKnowledgeTool = tool({
  description:
    'Search the knowledge base for relevant information to help the user. ' +
    'Use the collection specified in your instructions.',
  inputSchema: searchKnowledgeSchema,
  execute: async (input) => {
    const program = Effect.gen(function* () {
      const fk = yield* FormKnowledgeService;

      const result = yield* fk.searchKnowledge({
        query: input.query,
        collection: input.collection,
        maxResults: input.maxResults,
      });

      return {
        action: 'knowledgeResult' as const,
        query: result.query,
        collection: result.collection,
        documents: result.documents,
        message:
          result.documents.length > 0
            ? `Found ${String(result.documents.length)} relevant document(s)`
            : 'No relevant documents found',
      };
    });

    return program.pipe(
      // Graceful fallback on any error
      Effect.catchAll((error) =>
        Effect.succeed({
          action: 'knowledgeResult' as const,
          query: input.query,
          collection: input.collection,
          documents: [] as const,
          error: '_tag' in error ? error._tag : 'Knowledge base is temporarily unavailable',
        })
      ),
      Effect.provide(FormKnowledgeServiceLayer),
      Effect.runPromise
    );
  },
});
