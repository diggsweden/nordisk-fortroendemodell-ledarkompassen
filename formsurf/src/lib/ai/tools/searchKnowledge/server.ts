/**
 * Search knowledge tool - server definition.
 *
 * Allows the AI to search the ChromaDB knowledge base (RAG) for
 * contextual information to help users fill out forms.
 *
 * This is a SERVER-ONLY tool - it has an execute function that runs
 * on the server during AI streaming. No client executor needed.
 *
 * Uses FormKnowledgeService with Effect for error handling and tracing.
 */

import { tool } from "ai";
import { Effect } from "effect";

import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { toolRuntime } from "@/lib/effect/toolRuntime";

import { contextSchema, inputSchema, outputSchema } from "./shared";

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
    "Search the knowledge base for relevant information to answer questions, clarify requirements, or provide additional context.",
  inputSchema,
  outputSchema,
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
        locale: parsedContext.locale,
      });

      return {
        documents: result.documents,
      };
    });

    return program.pipe(
      // Graceful fallback on any error
      Effect.catchAll((error) =>
        Effect.sync(() => {
          console.error("[searchKnowledgeTool] Error:", error);
        }).pipe(
          Effect.andThen(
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
        ),
      ),
      toolRuntime.runPromise,
    );
  },
});
