/**
 * Attachment hydration service for converting between storage and runtime
 * message formats.
 *
 * Converts between two representations:
 *
 * **Stored (Valkey)**: FileParts with URL references — small, fast to persist.
 * **Hydrated (in-memory)**: TextParts with `<attachment>` tags — full text for
 *   accurate token counting and model consumption.
 *
 * The `<attachment>` tag is self-contained: it carries the URL, original filename,
 * and media type so dehydration can reconstruct the FilePart without external
 * context.
 *
 * Only text-extractable file types (office documents, text, PDF) are
 * hydrated. Images pass through unchanged (models handle them natively via
 * FilePart).
 *
 * Hydration is also where personal identifiers are masked (see
 * lib/privacy/pii-masking.ts). Every user message reaches the model through
 * here, stored or incoming, so masking the user's text and the extracted file
 * text at this point keeps the originals out of Mistral and out of Valkey,
 * including history stored before masking existed. Images cannot be masked
 * and reach the model as uploaded.
 */
import "server-only";

import type { FileUIPart } from "ai";
import { Context, Effect, Layer } from "effect";

import type { FormSurfUIMessage } from "@/lib/ai/types";
import {
  addPiiCounts,
  maskPii,
  type PiiCounts,
  totalMasked,
} from "@/lib/privacy/pii-masking";
import { TEXT_EXTRACTABLE_MIME_TYPES } from "@/lib/uploads/config";

import { FileStorageService } from "./FileStorageService";

// =============================================================================
// Types
// =============================================================================

type FormSurfPart = FormSurfUIMessage["parts"][number];

/**
 * Parsed result from an `<attachment>` tag.
 */
type ParsedAttachment = {
  url: string;
  name: string;
  mediaType: string;
};

// =============================================================================
// Tag Format (private)
// =============================================================================

/**
 * Opening prefix used to detect hydrated attachment TextParts.
 */
const ATTACHMENT_OPEN = "<attachment ";

/**
 * Closing tag for attachment content.
 */
const ATTACHMENT_CLOSE = "\n</attachment>";

/**
 * Build a tagged TextPart string from file metadata and content.
 *
 * Format:
 * ```
 * <attachment url="/uploads/..." name="report.xlsx" mediaType="application/vnd...">
 * file text content
 * </attachment>
 * ```
 */
function buildAttachmentTag(
  url: string,
  name: string,
  mediaType: string,
  content: string,
): string {
  return `<attachment url="${url}" name="${name}" mediaType="${mediaType}">\n${content}\n</attachment>`;
}

/**
 * Parse an `<attachment>` tag into its constituent parts.
 * Returns null if the text isn't a valid attachment tag.
 */
function parseAttachmentTag(text: string): ParsedAttachment | null {
  if (!text.startsWith(ATTACHMENT_OPEN) || !text.endsWith(ATTACHMENT_CLOSE)) {
    return null;
  }

  const headerEnd = text.indexOf(">\n");
  if (headerEnd === -1) return null;

  const header = text.slice(0, headerEnd + 1);

  const urlMatch = header.match(/url="([^"]+)"/);
  const nameMatch = header.match(/name="([^"]+)"/);
  const mediaTypeMatch = header.match(/mediaType="([^"]+)"/);

  if (!urlMatch?.[1] || !nameMatch?.[1] || !mediaTypeMatch?.[1]) return null;

  return {
    url: urlMatch[1],
    name: nameMatch[1],
    mediaType: mediaTypeMatch[1],
  };
}

// =============================================================================
// Attachment Hydration Service
// =============================================================================

/**
 * Service for converting between storage format (FilePart references) and
 * runtime format (tagged TextParts with inlined content).
 *
 * Used internally by ConversationService — callers of ConversationService
 * do not interact with this service directly.
 *
 * Provides:
 * - Hydration: FileParts → tagged TextParts (reads from disk)
 * - Dehydration: tagged TextParts → FileParts (pure, no I/O)
 * - Single-message hydration for incoming client messages
 */
export class AttachmentHydrationService extends Context.Service<AttachmentHydrationService>()(
  "AttachmentHydrationService",
  {
    make: Effect.gen(function* () {
      const fileStorage = yield* FileStorageService;

      /**
       * Core hydration implementation. Reads file content from disk via
       * FileStorageService and wraps it in `<attachment>` tags that carry
       * enough metadata for round-trip dehydration.
       *
       * Images pass through unchanged — models handle those natively.
       * On read failure, the FilePart is replaced with a fallback TextPart.
       */
      const hydrateMessages = (
        messages: FormSurfUIMessage[],
        conversationId: string,
      ): Effect.Effect<FormSurfUIMessage[]> =>
        Effect.gen(function* () {
          const result: FormSurfUIMessage[] = [];
          const masked: PiiCounts = {};
          const mask = (text: string) => {
            const { text: maskedText, counts } = maskPii(text);
            addPiiCounts(masked, counts);
            return maskedText;
          };

          for (const message of messages) {
            if (message.role !== "user") {
              result.push(message);
              continue;
            }

            const newParts: FormSurfPart[] = [];

            for (const part of message.parts) {
              if (part.type === "text") {
                newParts.push({ ...part, text: mask(part.text) });
                continue;
              }

              if (
                part.type !== "file" ||
                !TEXT_EXTRACTABLE_MIME_TYPES.has(part.mediaType)
              ) {
                newParts.push(part);
                continue;
              }

              const filePart = part as FileUIPart;
              // The filename reaches the model too, e.g. "CV 811218-9876.pdf".
              const label = mask(filePart.filename ?? "document");

              const textContent = yield* fileStorage
                .readTextContent(filePart.url, conversationId)
                .pipe(
                  Effect.catch((error) =>
                    Effect.gen(function* () {
                      yield* Effect.logWarning(
                        "Failed to read file for hydration, using fallback",
                        {
                          url: filePart.url,
                          conversationId,
                          error: String(error),
                        },
                      );
                      return `[Could not read file: ${label}]`;
                    }),
                  ),
                );

              newParts.push({
                type: "text" as const,
                text: buildAttachmentTag(
                  filePart.url,
                  label,
                  filePart.mediaType,
                  mask(textContent),
                ),
              });
            }

            result.push({ ...message, parts: newParts });
          }

          // Counts only — never the masked values.
          if (totalMasked(masked) > 0) {
            yield* Effect.annotateCurrentSpan(
              "pii.masked",
              totalMasked(masked),
            );
            yield* Effect.logInfo(
              "Masked personal identifiers in user content",
              {
                conversationId,
                ...masked,
              },
            );
          }

          return result;
        });

      return {
        /**
         * Hydrate text-extractable FileParts into tagged TextParts.
         *
         * @param messages - Messages to hydrate (typically loaded from Valkey)
         * @param conversationId - For file-conversation binding validation
         * @returns Hydrated messages with text-extractable files inlined
         */
        hydrate: (
          messages: FormSurfUIMessage[],
          conversationId: string,
        ): Effect.Effect<FormSurfUIMessage[]> =>
          hydrateMessages(messages, conversationId).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("attachmentHydration.hydrate", {
              attributes: { conversationId, messageCount: messages.length },
            }),
          ),

        /**
         * Hydrate a single message. Convenience wrapper for the incoming
         * client message which isn't loaded from storage.
         *
         * @param message - Single message to hydrate
         * @param conversationId - For file-conversation binding validation
         * @returns The hydrated message
         */
        hydrateMessage: (
          message: FormSurfUIMessage,
          conversationId: string,
        ): Effect.Effect<FormSurfUIMessage> =>
          hydrateMessages([message], conversationId).pipe(
            Effect.map(([hydrated]) => hydrated),
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("attachmentHydration.hydrateMessage", {
              attributes: { conversationId, messageId: message.id },
            }),
          ),

        /**
         * Dehydrate tagged TextParts back into FileParts for storage.
         *
         * Scans for TextParts that match the `<attachment>` tag format and
         * reconstructs the original FilePart from the embedded metadata.
         *
         * This is a pure function — no file I/O needed.
         *
         * @param messages - Messages to dehydrate (before persisting to Valkey)
         * @returns Messages with attachment TextParts converted back to FileParts
         */
        dehydrate: (messages: FormSurfUIMessage[]): FormSurfUIMessage[] =>
          messages.map((message) => {
            if (message.role !== "user") return message;

            const hasAttachmentTag = message.parts.some(
              (part) =>
                part.type === "text" && part.text.startsWith(ATTACHMENT_OPEN),
            );

            if (!hasAttachmentTag) return message;

            const newParts: FormSurfPart[] = message.parts.map(
              (part): FormSurfPart => {
                if (
                  part.type !== "text" ||
                  !part.text.startsWith(ATTACHMENT_OPEN)
                ) {
                  return part;
                }

                const parsed = parseAttachmentTag(part.text);
                if (!parsed) return part;

                return {
                  type: "file" as const,
                  url: parsed.url,
                  mediaType: parsed.mediaType,
                  filename: parsed.name,
                };
              },
            );

            return { ...message, parts: newParts };
          }),
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(FileStorageService.layer),
  );
}
