/**
 * Search knowledge tool - server definition.
 *
 * Allows the AI to search the ChromaDB knowledge base (RAG) for
 * contextual information to help users fill out forms.
 *
 * This tool has an execute function that runs on the server during
 * AI streaming. No client executor needed.
 *
 * Uses FormKnowledgeService with Effect for error handling and tracing.
 */
import "server-only";

import type { ModelMessage, ToolResultPart } from "ai";
import { tool } from "ai";
import { Effect } from "effect";

import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { toolRuntime } from "@/lib/effect/toolRuntime";

import { contextSchema, inputSchema, outputSchema } from "./shared";

// TODO: If we can replace the execute callback w/ an effect program, get rid of this.
function debugLog(...args: Parameters<typeof console.log>) {
  if (process.env.NODE_ENV === "development") {
    console.log(...args);
  }
}

/**
 * Document identity for deduplication.
 * Uses filename + chunk position as unique key.
 */
type DocumentIdentity = {
  filename?: string;
  url?: string;
  /** Content hash for same-source deduplication */
  contentHash: string;
};

/**
 * Extract documents array from a ToolResultPart output.
 * The output is a discriminated union - we need to handle the 'json' type.
 */
function extractDocumentsFromOutput(
  output: ToolResultPart["output"],
):
  | Array<{ index?: number; filename?: string; url?: string; content?: string }>
  | undefined {
  // Handle 'json' type output which contains our documents
  if (
    output.type === "json" &&
    typeof output.value === "object" &&
    output.value !== null
  ) {
    const value = output.value as {
      documents?: Array<{
        index?: number;
        filename?: string;
        url?: string;
        content?: string;
      }>;
    };
    return value.documents;
  }
  return undefined;
}

/**
 * Create a simple content hash for deduplication.
 * Uses first 100 chars + length for fast comparison.
 */
function createContentHash(content: string): string {
  return `${content.slice(0, 100)}|${content.length}`;
}

/**
 * Build document identity key for deduplication lookup.
 */
function getDocumentKey(doc: DocumentIdentity): string {
  if (doc.filename) {
    return `file:${doc.filename}:${doc.contentHash}`;
  }
  if (doc.url) {
    return `url:${doc.url}:${doc.contentHash}`;
  }
  return `content:${doc.contentHash}`;
}

/**
 * Extract seen document identities from previous search results.
 * Used to deduplicate new results against conversation history.
 */
function getSeenDocuments(messages: ModelMessage[]): Set<string> {
  const seen = new Set<string>();

  for (const message of messages) {
    if (message.role !== "tool") continue;

    for (const part of message.content) {
      if (part.type !== "tool-result" || part.toolName !== "searchKnowledge") {
        continue;
      }

      const documents = extractDocumentsFromOutput(part.output);
      if (!documents) continue;

      for (const doc of documents) {
        if (doc.content) {
          const identity: DocumentIdentity = {
            filename: doc.filename,
            url: doc.url,
            contentHash: createContentHash(doc.content),
          };
          seen.add(getDocumentKey(identity));
        }
      }
    }
  }

  return seen;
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

  debugLog("[getNextStartIndex] Scanning", messages.length, "messages");

  for (const message of messages) {
    if (message.role !== "tool") continue;

    debugLog(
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

      debugLog(
        "[getNextStartIndex] Found searchKnowledge result, output type:",
        part.output.type,
      );

      const documents = extractDocumentsFromOutput(part.output);
      if (!documents) {
        debugLog("[getNextStartIndex] No documents found in output");
        continue;
      }

      debugLog("[getNextStartIndex] Found", documents.length, "documents");

      for (const doc of documents) {
        if (typeof doc.index === "number") {
          debugLog("[getNextStartIndex] Document index:", doc.index);
          if (doc.index > maxIndex) {
            maxIndex = doc.index;
          }
        }
      }
    }
  }

  const startIndex = maxIndex + 1;
  debugLog("[getNextStartIndex] Returning startIndex:", startIndex);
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
    debugLog("[searchKnowledgeTool] Execute called with query:", input.query);
    debugLog("[searchKnowledgeTool] Messages count:", messages.length);

    // Parse context early to check for lastCitationIndex optimization
    const parsedContext = contextSchema.safeParse(context);

    // Use server-stored lastCitationIndex if available (O(1) vs O(n) message scan)
    // Fall back to scanning messages if not provided (backward compatible)
    let startIndex: number;
    if (
      parsedContext.success &&
      typeof parsedContext.data.lastCitationIndex === "number" &&
      parsedContext.data.lastCitationIndex >= 0
    ) {
      startIndex = parsedContext.data.lastCitationIndex + 1;
      debugLog(
        "[searchKnowledgeTool] Using cached lastCitationIndex:",
        startIndex,
      );
    } else {
      // Fall back to scanning messages (O(n))
      startIndex = getNextStartIndex(messages);
      debugLog(
        "[searchKnowledgeTool] Calculated startIndex from messages:",
        startIndex,
      );
    }

    // Get previously seen documents for deduplication
    const seenDocuments = getSeenDocuments(messages);
    debugLog(
      "[searchKnowledgeTool] Previously seen documents:",
      seenDocuments.size,
    );

    const program = Effect.gen(function* () {
      if (!parsedContext.success) {
        // Return empty results for invalid context (graceful degradation)
        yield* Effect.logError("Invalid context", {
          error: parsedContext.error,
        });
        return { documents: [] as const };
      }
      const ctx = parsedContext.data;
      const fk = yield* FormKnowledgeService;

      // Request extra results to account for potential duplicates
      const extraResults = seenDocuments.size > 0 ? 2 : 0;
      const result = yield* fk.searchKnowledge({
        query: input.query,
        maxResults: 3 + extraResults,
        collection: ctx.knowledgeCollection,
        locale: ctx.locale,
        startIndex,
      });

      // Filter out duplicates and limit to 3 results
      const filteredDocuments = [];
      let currentIndex = startIndex;

      for (const doc of result.documents) {
        const identity: DocumentIdentity = {
          filename: "filename" in doc ? doc.filename : undefined,
          url: "url" in doc ? doc.url : undefined,
          contentHash: createContentHash(doc.content),
        };
        const key = getDocumentKey(identity);

        if (seenDocuments.has(key)) {
          yield* Effect.logDebug("Skipping duplicate", {
            keyPreview: key.slice(0, 50),
          });
          continue;
        }

        // Reassign index for continuity after filtering
        filteredDocuments.push({
          ...doc,
          index: currentIndex++,
        });

        if (filteredDocuments.length >= 3) break;
      }

      yield* Effect.logDebug("Search returned documents", {
        total: result.documents.length,
        filtered: filteredDocuments.length,
        indexes: filteredDocuments.map((d) => d.index),
      });

      return {
        documents: filteredDocuments,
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
