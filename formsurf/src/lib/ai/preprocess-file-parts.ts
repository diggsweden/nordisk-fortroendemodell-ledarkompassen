/**
 * Preprocessing for file attachments in chat messages.
 *
 * Converts text-extractable file parts (txt, md, csv, docx, xlsx) from
 * FilePart → TextPart so the LLM receives the content as text.
 * Images and PDFs pass through unchanged for native model handling.
 *
 * Security:
 * - Uses authoritative MIME type from storage (not client-provided mediaType)
 * - Enforces conversation binding (files must belong to the current conversation)
 * - Path containment via shared safe-path utility
 */
import "server-only";

import type { UIMessage } from "ai";
import { Effect } from "effect";

import { FileStorageService } from "@/lib/effect/services/FileStorageService";
import { TEXT_EXTRACTABLE_MIME_TYPES } from "@/lib/uploads/config";
import { extractText } from "@/lib/uploads/extract-text";

/**
 * Extract text from a single file part, returning a fallback message on any error.
 *
 * Uses authoritative MIME from storage read (not client-provided part.mediaType).
 * Enforces conversation binding via expectedConversationId.
 */
function extractFilePart(
  part: { url: string; mediaType: string; filename?: string },
  fileStorage: Effect.Effect.Success<typeof FileStorageService>,
  conversationId: string,
): Effect.Effect<string, never, never> {
  const label = part.filename ?? "unknown";

  return Effect.gen(function* () {
    const url = new URL(part.url, "http://localhost");
    const parsed = fileStorage.parseUploadUrl(url);
    if (!parsed) {
      return `[Could not read file: ${label}]`;
    }

    // Conversation binding: reject cross-conversation file references
    if (parsed.conversationId !== conversationId) {
      return `[Could not read file: ${label}]`;
    }

    // Read file — storage returns authoritative MIME type
    const { data, mediaType } = yield* fileStorage.read(
      parsed.relativePath,
      conversationId,
    );

    // Use authoritative MIME from storage, not client-provided part.mediaType
    if (!TEXT_EXTRACTABLE_MIME_TYPES.has(mediaType)) {
      return `[Could not read file: ${label}]`;
    }

    const text = yield* Effect.tryPromise({
      try: () => extractText(data, mediaType),
      catch: () => `[Failed to extract text from: ${label}]`,
    });
    return text;
  }).pipe(
    Effect.catchAll(() =>
      Effect.succeed(`[Failed to extract text from: ${label}]`),
    ),
  );
}

/**
 * Preprocess file attachments in chat messages.
 *
 * For each FilePart whose mediaType is in TEXT_EXTRACTABLE_MIME_TYPES:
 * 1. Parse and validate URL via safe-path (containment + conversation binding)
 * 2. Read file bytes from storage (authoritative MIME)
 * 3. Extract text content
 * 4. Replace the FilePart with a TextPart containing the extracted text
 *
 * @param messages - Chat messages to preprocess
 * @param conversationId - Current conversation ID for binding check
 * @returns New messages array (does not mutate the originals)
 */
export function preprocessFileAttachments(
  messages: UIMessage[],
  conversationId: string,
): Effect.Effect<UIMessage[], never, FileStorageService> {
  return Effect.gen(function* () {
    const fileStorage = yield* FileStorageService;

    const processed: UIMessage[] = [];

    for (const message of messages) {
      if (message.role !== "user") {
        processed.push(message);
        continue;
      }

      let hasTextExtractable = false;
      for (const part of message.parts) {
        if (
          part.type === "file" &&
          TEXT_EXTRACTABLE_MIME_TYPES.has(part.mediaType)
        ) {
          hasTextExtractable = true;
          break;
        }
      }

      if (!hasTextExtractable) {
        processed.push(message);
        continue;
      }

      // Process parts, replacing text-extractable files with text parts
      const newParts: UIMessage["parts"] = [];

      for (const part of message.parts) {
        if (
          part.type !== "file" ||
          !TEXT_EXTRACTABLE_MIME_TYPES.has(part.mediaType)
        ) {
          newParts.push(part);
          continue;
        }

        const textContent = yield* extractFilePart(
          part,
          fileStorage,
          conversationId,
        );
        const label = part.filename ?? "document";
        newParts.push({
          type: "text" as const,
          text: `[Attached: ${label}]\n\n${textContent}`,
        });
      }

      processed.push({ ...message, parts: newParts });
    }

    return processed;
  });
}
