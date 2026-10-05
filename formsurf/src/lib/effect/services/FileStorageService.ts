/**
 * File storage service for handling uploaded files.
 *
 * This service handles:
 * - Saving uploaded files to the filesystem
 * - Generating public URLs for uploaded files
 * - Reading files for AI model access (experimental_download)
 * - Deleting conversation files
 *
 * Files are stored at:
 *   {UPLOADS_DISK_PATH}/{conversationId}/{fileId}.{ext}
 *
 * Public URLs are:
 *   {UPLOADS_URL_PREFIX}/{conversationId}/{fileId}.{ext}
 *
 * The mapping between URLs and disk is:
 *   Strip UPLOADS_URL_PREFIX from URL → relative path → join with UPLOADS_DISK_PATH
 */
import "server-only";

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { Context, Effect, Layer } from "effect";
import mime from "mime";

import { TEXT_EXTRACTABLE_MIME_TYPES } from "@/lib/uploads/config";
import { extractText } from "@/lib/uploads/extract-text";
import {
  isInternalUploadUrl,
  joinUploadPath,
  parseUploadUrl,
  resolveUploadPath,
} from "@/lib/uploads/safe-path";

import { NotFoundError, StorageError } from "../errors";

// =============================================================================
// Constants
// =============================================================================

/**
 * Full URL prefix for upload URLs (e.g., "http://localhost:3001/uploads" or "https://domain.com/uploads").
 * If a URL starts with this, it's one of our local uploads.
 */
const UPLOADS_URL_PREFIX = process.env.UPLOADS_URL_PREFIX ?? "/uploads";

/**
 * Filesystem root where uploads are stored (e.g., "uploads" or "/app/uploads").
 * Stripping UPLOADS_URL_PREFIX from a URL gives the relative path under this directory.
 */
const UPLOADS_DISK_PATH = process.env.UPLOADS_DISK_PATH ?? "uploads";

// Note: File validation (size, MIME type) is now done in the upload route
// using magic byte detection for security. See app/actions/upload.ts.

// =============================================================================
// Types
// =============================================================================

/**
 * Result of saving a file.
 */
export type SaveFileResult = {
  /** Generated file ID */
  fileId: string;
  /** Public URL for the file */
  url: string;
  /** Original filename */
  filename: string;
  /** MIME type */
  mediaType: string;
  /** File size in bytes */
  size: number;
};

/**
 * Result of reading a file.
 */
export type ReadFileResult = {
  /** File data */
  data: Uint8Array;
  /** MIME type */
  mediaType: string;
};

// =============================================================================
// Utilities
// =============================================================================

/**
 * For PDF, docx and xlsx, extract text from the in-memory buffer and return
 * it as UTF-8 encoded bytes. For everything else (images, plaintext),
 * return the original buffer unchanged.
 *
 * Fails with StorageError if extraction fails — we never store unprocessed
 * binary uploads on disk.
 */
const prepareBuffer = (
  buffer: Uint8Array,
  mimeType: string,
): Effect.Effect<Uint8Array, StorageError> => {
  const isOfficeFile =
    TEXT_EXTRACTABLE_MIME_TYPES.has(mimeType) && !mimeType.startsWith("text/");

  if (!isOfficeFile) return Effect.succeed(buffer);

  return Effect.tryPromise({
    try: () => extractText(buffer, mimeType),
    catch: (error) =>
      new StorageError({
        operation: "set",
        key: "extraction",
        message: "Text extraction failed for office file",
        cause: error,
      }),
  }).pipe(Effect.map((text) => new TextEncoder().encode(text)));
};

/**
 * Get MIME type from file extension using the `mime` library.
 */
function getMimeType(ext: string): string {
  return mime.getType(ext) ?? "application/octet-stream";
}

// =============================================================================
// Service
// =============================================================================

/**
 * Options for saving a file with pre-validated data.
 */
type SaveFileOptions = {
  /** Pre-read file data */
  buffer: Uint8Array;
  /** Verified MIME type from magic byte detection */
  verifiedMimeType: string;
  /** File extension (e.g., ".png") */
  extension: string;
};

/**
 * Service for storing and retrieving uploaded files.
 *
 * Provides:
 * - File upload to filesystem
 * - Public URL generation
 * - File reading for AI models (binary read, URL-based read, text content read)
 * - Conversation file deletion
 *
 * @example
 * ```typescript
 * const fileStorage = yield* FileStorageService;
 *
 * // Save a file with pre-validated data
 * const result = yield* fileStorage.save(
 *   conversationId,
 *   { name: file.name, size: file.size },
 *   { buffer, verifiedMimeType: "image/png", extension: ".png" }
 * );
 * // result.url = "https://example.com/uploads/conv-123/file-456.png"
 *
 * // Read a file for AI model
 * const { data, mediaType } = yield* fileStorage.read("conv-123/file-456.png");
 *
 * // Read by URL (returns null on failure — for AI SDK download callback)
 * const result = yield* fileStorage.readByUrl(url, conversationId);
 * ```
 */
export class FileStorageService extends Context.Service<FileStorageService>()(
  "FileStorageService",
  {
    make: Effect.gen(function* () {
      /**
       * Read a file from the filesystem with path containment.
       *
       * @param relativePath - Path relative to uploads directory (e.g., "conversationId/fileId.ext")
       * @param expectedConversationId - If provided, verifies the file belongs to this conversation
       * @returns Effect yielding the file data and MIME type
       */
      const read = (
        relativePath: string,
        expectedConversationId?: string,
      ): Effect.Effect<ReadFileResult, StorageError | NotFoundError> =>
        Effect.gen(function* () {
          const parsed = resolveUploadPath(relativePath, UPLOADS_DISK_PATH);
          if (!parsed) {
            return yield* new NotFoundError({
              resource: "File",
              id: relativePath,
            });
          }

          // Conversation binding: reject cross-conversation file access
          if (
            expectedConversationId &&
            parsed.conversationId !== expectedConversationId
          ) {
            return yield* new NotFoundError({
              resource: "File",
              id: relativePath,
            });
          }

          const ext = path.extname(parsed.absolutePath);

          // Check if file exists
          yield* Effect.tryPromise({
            try: () => fs.access(parsed.absolutePath),
            catch: () =>
              new NotFoundError({
                resource: "File",
                id: relativePath,
              }),
          });

          // Read file content
          const data = yield* Effect.tryPromise({
            try: () => fs.readFile(parsed.absolutePath),
            catch: (error) =>
              new StorageError({
                operation: "get",
                key: parsed.absolutePath,
                message: "Failed to read file",
                cause: error,
              }),
          });

          return {
            data,
            mediaType: getMimeType(ext),
          };
        }).pipe(
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("fileStorage.read", {
            attributes: { relativePath },
          }),
        );

      return {
        /**
         * Save an uploaded file to the filesystem.
         *
         * @param conversationId - Conversation this file belongs to
         * @param file - File metadata (name, size)
         * @param options - Pre-validated buffer and MIME type
         * @returns Effect yielding the save result with public URL
         */
        save: (
          conversationId: string,
          file: { name: string; size: number },
          options: SaveFileOptions,
        ): Effect.Effect<SaveFileResult, StorageError> =>
          Effect.gen(function* () {
            const { buffer, verifiedMimeType, extension } = options;

            // For PDF, docx and xlsx, extract text before writing to disk.
            // Fails the save if extraction fails.
            const saveBuffer = yield* prepareBuffer(buffer, verifiedMimeType);

            // Generate unique file ID
            const fileId = crypto.randomUUID();
            const filename = `${fileId}${extension}`;

            // Build paths (see joinUploadPath for the turbopackIgnore rationale)
            const dirPath = joinUploadPath(UPLOADS_DISK_PATH, conversationId);
            const filePath = joinUploadPath(dirPath, filename);

            // Ensure directory exists
            yield* Effect.tryPromise({
              try: () => fs.mkdir(dirPath, { recursive: true }),
              catch: (error) =>
                new StorageError({
                  operation: "set",
                  key: dirPath,
                  message: "Failed to create upload directory",
                  cause: error,
                }),
            });

            // Write file to disk
            yield* Effect.tryPromise({
              try: () => fs.writeFile(filePath, saveBuffer),
              catch: (error) =>
                new StorageError({
                  operation: "set",
                  key: filePath,
                  message: "Failed to write file to disk",
                  cause: error,
                }),
            });

            // Build public URL
            const url = `${UPLOADS_URL_PREFIX}/${conversationId}/${filename}`;

            return {
              fileId,
              url,
              filename: file.name,
              mediaType: verifiedMimeType,
              size: file.size,
            };
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("fileStorage.save", {
              attributes: { conversationId, size: file.size },
            }),
          ),

        read,

        /**
         * Read a file by its upload URL.
         *
         * Combines URL validation, path parsing, conversation binding, and file
         * reading in a single call. Returns null (instead of failing) when the
         * URL is external, invalid, or the file can't be read — matching the
         * contract expected by the AI SDK's experimental_download callback.
         *
         * @param url - URL to resolve (only internal upload URLs are handled)
         * @param conversationId - If provided, rejects cross-conversation access
         * @returns Effect yielding ReadFileResult or null
         */
        readByUrl: (
          url: URL,
          conversationId?: string,
        ): Effect.Effect<ReadFileResult | null> =>
          Effect.gen(function* () {
            if (!isInternalUploadUrl(url)) return null;

            const parsed = parseUploadUrl(url, UPLOADS_DISK_PATH);
            if (!parsed) {
              yield* Effect.logWarning("Invalid upload URL", {
                url: url.toString(),
              });
              return null;
            }

            if (conversationId && parsed.conversationId !== conversationId) {
              yield* Effect.logWarning(
                "Cross-conversation file access rejected",
                {
                  url: url.toString(),
                  expectedConversation: conversationId,
                  actualConversation: parsed.conversationId,
                },
              );
              return null;
            }

            return yield* read(parsed.relativePath);
          }).pipe(
            Effect.catch((error) =>
              Effect.logError("Failed to read file by URL", { error }).pipe(
                Effect.as(null),
              ),
            ),
            Effect.withSpan("fileStorage.readByUrl", {
              attributes: { url: url.toString(), conversationId },
            }),
          ),

        /**
         * Get the filesystem path for a file.
         *
         * @param conversationId - Conversation ID
         * @param fileId - File ID with extension
         * @returns Full filesystem path
         */
        getFilePath: (conversationId: string, fileId: string): string =>
          joinUploadPath(UPLOADS_DISK_PATH, conversationId, fileId),

        /**
         * Delete all files for a conversation.
         *
         * @param conversationId - Conversation to delete files for
         */
        deleteConversation: (
          conversationId: string,
        ): Effect.Effect<void, StorageError> =>
          Effect.gen(function* () {
            const dirPath = joinUploadPath(UPLOADS_DISK_PATH, conversationId);

            yield* Effect.tryPromise({
              try: () => fs.rm(dirPath, { recursive: true, force: true }),
              catch: (error) =>
                new StorageError({
                  operation: "delete",
                  key: dirPath,
                  message: "Failed to delete conversation files",
                  cause: error,
                }),
            });

            yield* Effect.logDebug("Deleted", { conversationId });
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("fileStorage.deleteConversation", {
              attributes: { conversationId },
            }),
          ),

        /**
         * Delete a single uploaded file from disk.
         *
         * Parses the upload URL, validates path containment and conversation
         * binding, then removes the file. Silently succeeds if the file does
         * not exist (idempotent).
         *
         * @param fileUrl - Internal upload URL (e.g., "/uploads/conv-id/file-id.docx")
         * @param conversationId - Expected conversation ID for binding check
         */
        deleteFile: (
          fileUrl: string,
          conversationId: string,
        ): Effect.Effect<void, StorageError | NotFoundError> =>
          Effect.gen(function* () {
            const parsed = parseUploadUrl(
              new URL(fileUrl, "http://localhost"),
              UPLOADS_DISK_PATH,
            );

            if (!parsed) {
              return yield* new NotFoundError({
                resource: "File",
                id: fileUrl,
              });
            }

            // Conversation binding: reject cross-conversation file deletion
            if (parsed.conversationId !== conversationId) {
              return yield* new NotFoundError({
                resource: "File",
                id: fileUrl,
              });
            }

            yield* Effect.tryPromise({
              try: async () => {
                try {
                  await fs.unlink(parsed.absolutePath);
                } catch (error) {
                  // ENOENT = file already gone, treat as idempotent success
                  if (
                    error instanceof Error &&
                    "code" in error &&
                    (error as NodeJS.ErrnoException).code === "ENOENT"
                  ) {
                    return;
                  }
                  throw error;
                }
              },
              catch: (error) =>
                new StorageError({
                  operation: "delete",
                  key: parsed.absolutePath,
                  message: "Failed to delete file",
                  cause: error,
                }),
            });

            yield* Effect.logDebug("Deleted file", {
              fileUrl,
              conversationId,
            });
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("fileStorage.deleteFile", {
              attributes: { fileUrl, conversationId },
            }),
          ),

        /**
         * Read a file's text content from disk.
         *
         * Used by attachment hydration to convert FileParts into TextParts.
         * Parses the upload URL, validates path containment and conversation binding,
         * then reads the file as UTF-8 text.
         *
         * At upload time, office files are already extracted to text and overwrite the
         * original binary, and plaintext files are stored as-is — so this always reads
         * plain text regardless of the original file type.
         *
         * @param url - Internal upload URL (e.g., "/uploads/conv-id/file-id.xlsx")
         * @param conversationId - Expected conversation ID for binding check
         * @returns The file's text content
         */
        readTextContent: (
          url: string,
          conversationId: string,
        ): Effect.Effect<string, StorageError | NotFoundError> =>
          Effect.gen(function* () {
            const parsed = parseUploadUrl(
              new URL(url, "http://localhost"),
              UPLOADS_DISK_PATH,
            );

            if (!parsed) {
              return yield* new NotFoundError({
                resource: "File",
                id: url,
              });
            }

            // Conversation binding: reject cross-conversation file access
            if (parsed.conversationId !== conversationId) {
              return yield* new NotFoundError({
                resource: "File",
                id: url,
              });
            }

            // Read file as UTF-8 text
            const content = yield* Effect.tryPromise({
              try: () => fs.readFile(parsed.absolutePath, "utf-8"),
              catch: (error) =>
                new StorageError({
                  operation: "get",
                  key: parsed.absolutePath,
                  message: "Failed to read file text content",
                  cause: error,
                }),
            });

            return content;
          }).pipe(
            Effect.tapError((error) => Effect.logError(error)),
            Effect.withSpan("fileStorage.readTextContent", {
              attributes: { url, conversationId },
            }),
          ),

        /**
         * Check if a URL is for our uploads (not external).
         * Delegates to shared safe-path utility.
         */
        isInternalUploadUrl: (url: URL): boolean => isInternalUploadUrl(url),

        /**
         * Parse an upload URL into a safe, contained path.
         * Returns null if the URL is invalid, external, or escapes containment.
         */
        parseUploadUrl: (url: URL) => parseUploadUrl(url, UPLOADS_DISK_PATH),
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
