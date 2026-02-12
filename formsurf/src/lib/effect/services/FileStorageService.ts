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
import { Effect } from "effect";

import {
  isInternalUploadUrl,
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
// using magic byte detection for security. See /api/upload/route.ts.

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
 * Get MIME type from file extension.
 */
function getMimeType(ext: string): string {
  const mimeTypes: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".json": "application/json",
    ".csv": "text/csv",
    ".docx":
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx":
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
  return mimeTypes[ext.toLowerCase()] ?? "application/octet-stream";
}

// =============================================================================
// Service Implementation
// =============================================================================

/**
 * Options for saving a file with pre-validated data.
 */
type SaveFileOptions = {
  /** Pre-read file buffer (avoids re-reading) */
  buffer: ArrayBuffer;
  /** Verified MIME type from magic byte detection */
  verifiedMimeType: string;
  /** File extension (e.g., ".png") */
  extension: string;
};

const makeService = () => ({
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

      // Generate unique file ID
      const fileId = crypto.randomUUID();
      const filename = `${fileId}${extension}`;

      // Build paths
      const dirPath = path.join(UPLOADS_DISK_PATH, conversationId);
      const filePath = path.join(dirPath, filename);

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
        try: () => fs.writeFile(filePath, Buffer.from(buffer)),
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

  /**
   * Read a file from the filesystem with path containment.
   *
   * @param relativePath - Path relative to uploads directory (e.g., "conversationId/fileId.ext")
   * @param expectedConversationId - If provided, verifies the file belongs to this conversation
   * @returns Effect yielding the file data and MIME type
   */
  read: (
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
        data: new Uint8Array(data),
        mediaType: getMimeType(ext),
      };
    }).pipe(
      Effect.tapError((error) => Effect.logError(error)),
      Effect.withSpan("fileStorage.read", {
        attributes: { relativePath },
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
    path.join(UPLOADS_DISK_PATH, conversationId, fileId),

  /**
   * Delete all files for a conversation.
   *
   * @param conversationId - Conversation to delete files for
   */
  deleteConversation: (
    conversationId: string,
  ): Effect.Effect<void, StorageError> =>
    Effect.gen(function* () {
      const dirPath = path.join(UPLOADS_DISK_PATH, conversationId);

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
   * Check if a URL is for our uploads (not external).
   * Delegates to shared safe-path utility.
   */
  isInternalUploadUrl: (url: URL): boolean => isInternalUploadUrl(url),

  /**
   * Parse an upload URL into a safe, contained path.
   * Returns null if the URL is invalid, external, or escapes containment.
   */
  parseUploadUrl: (url: URL) => parseUploadUrl(url, UPLOADS_DISK_PATH),
});

// =============================================================================
// File Storage Service
// =============================================================================

/**
 * Service for storing and retrieving uploaded files.
 *
 * Provides:
 * - File upload to filesystem
 * - Public URL generation
 * - File reading for AI models
 * - Conversation file deletion
 *
 * @example
 * ```typescript
 * // Save a file with pre-validated data
 * const result = yield* FileStorageService.save(
 *   conversationId,
 *   { name: file.name, size: file.size },
 *   { buffer, verifiedMimeType: "image/png", extension: ".png" }
 * );
 * // result.url = "https://example.com/uploads/conv-123/file-456.png"
 *
 * // Read a file for AI model
 * const { data, mediaType } = yield* FileStorageService.read("conv-123/file-456.png");
 * ```
 */
export class FileStorageService extends Effect.Service<FileStorageService>()(
  "FileStorageService",
  {
    accessors: true,
    effect: Effect.sync(() => makeService()),
  },
) {}
