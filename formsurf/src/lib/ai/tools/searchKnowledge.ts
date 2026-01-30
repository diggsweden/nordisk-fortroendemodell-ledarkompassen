/**
 * Search knowledge tool definition.
 *
 * Allows the AI to search the ChromaDB knowledge base (RAG) for
 * contextual information to help users fill out forms.
 *
 * Uses FormKnowledgeService with Effect for error handling and tracing.
 */

import { tool } from "ai";
import { Effect } from "effect";
import { z } from "zod";

import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { toolRuntime } from "@/lib/effect/toolRuntime";

// =============================================================================
// Tool Schema
// =============================================================================

const searchKnowledgeSchema = z.object({
  query: z.string().describe("Search query for the knowledge base"),
});

// =============================================================================
// Tool Definition
// =============================================================================

const contextSchema = z.object({
  knowledgeCollection: z
    .string()
    .describe("Name of the knowledge collection to search"),
});

/**
 * Source document schema - discriminated union for url vs file sources.
 */
const sourceDocumentSchema = z.discriminatedUnion("mediaType", [
  z.object({
    content: z.string().describe("Content of the document"),
    title: z.string().describe("Document title"),
    mediaType: z.literal("url"),
    url: z.string().describe("External URL to the source"),
  }),
  z.object({
    content: z.string().describe("Content of the document"),
    title: z.string().describe("Document title"),
    mediaType: z.literal("file"),
    filename: z.string().describe("Source filename"),
  }),
]);

const outputSchema = z.object({
  documents: z.array(sourceDocumentSchema),
});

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
    "Search the knowledge base for relevant information to help the user.",
  inputSchema: searchKnowledgeSchema,
  outputSchema: outputSchema,
  execute: async (input, { experimental_context: context }) => {
    const program = Effect.gen(function* () {
      const parsedContext = yield* Effect.try(() =>
        contextSchema.parse(context),
      );
      const fk = yield* FormKnowledgeService;

      const result = yield* fk.searchKnowledge({
        query: input.query,
        maxResults: 3,
        collection: parsedContext.knowledgeCollection,
      });

      return {
        documents: result.documents,
      };
    });

    return program.pipe(
      // Graceful fallback on any error
      Effect.catchAll((error) =>
        Effect.succeed({
          action: "knowledgeResult" as const,
          query: input.query,
          documents: [] as const,
          error:
            "_tag" in error
              ? error._tag
              : "Knowledge base is temporarily unavailable",
        }),
      ),
      toolRuntime.runPromise,
    );
  },
});
