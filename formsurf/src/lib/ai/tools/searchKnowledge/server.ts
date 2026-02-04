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

import type { ModelMessage, ToolResultPart } from "ai";
import { tool } from "ai";
import { Effect } from "effect";

import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { toolRuntime } from "@/lib/effect/toolRuntime";

import { contextSchema, inputSchema, outputSchema } from "./shared";

/**
 * Extract documents array from a ToolResultPart output.
 * The output is a discriminated union - we need to handle the 'json' type.
 */
function extractDocumentsFromOutput(
  output: ToolResultPart["output"],
): Array<{ index?: number }> | undefined {
  // Handle 'json' type output which contains our documents
  if (
    output.type === "json" &&
    typeof output.value === "object" &&
    output.value !== null
  ) {
    const value = output.value as { documents?: Array<{ index?: number }> };
    return value.documents;
  }
  return undefined;
}

/**
 * Extract the next available index from previous searchKnowledge tool results.
 * This ensures citation indexes are continuous across multiple tool calls.
 *
 * @param messages - The conversation messages including tool results
 * @returns The next available index (highest existing index + 1, or 0 if none)
 */
function getNextStartIndex(messages: ModelMessage[]): number {
  let maxIndex = -1;

  console.log("[getNextStartIndex] Scanning", messages.length, "messages");

  for (const message of messages) {
    if (message.role !== "tool") continue;

    console.log(
      "[getNextStartIndex] Found tool message with",
      message.content.length,
      "parts",
    );

    for (const part of message.content) {
      if (part.type !== "tool-result") {
        continue;
      }
      if (part.toolName !== "searchKnowledge") {
        continue;
      }

      console.log(
        "[getNextStartIndex] Found searchKnowledge result, output type:",
        part.output.type,
      );

      const documents = extractDocumentsFromOutput(part.output);
      if (!documents) {
        console.log("[getNextStartIndex] No documents found in output");
        continue;
      }

      console.log("[getNextStartIndex] Found", documents.length, "documents");

      for (const doc of documents) {
        if (typeof doc.index === "number") {
          console.log("[getNextStartIndex] Document index:", doc.index);
          if (doc.index > maxIndex) {
            maxIndex = doc.index;
          }
        }
      }
    }
  }

  const startIndex = maxIndex + 1;
  console.log("[getNextStartIndex] Returning startIndex:", startIndex);
  return startIndex;
}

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
  execute: async (input, { experimental_context: context, messages }) => {
    console.log(
      "[searchKnowledgeTool] Execute called with query:",
      input.query,
    );
    console.log("[searchKnowledgeTool] Messages count:", messages.length);

    // Calculate starting index to ensure continuous citation numbering
    const startIndex = getNextStartIndex(messages);
    console.log("[searchKnowledgeTool] Using startIndex:", startIndex);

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
        startIndex,
      });

      console.log(
        "[searchKnowledgeTool] Search returned",
        result.documents.length,
        "documents with indexes:",
        result.documents.map((d) => d.index),
      );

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
