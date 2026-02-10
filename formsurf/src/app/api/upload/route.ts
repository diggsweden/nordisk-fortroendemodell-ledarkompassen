/**
 * POST /api/upload - File upload endpoint for chat attachments.
 *
 * Accepts multipart/form-data with:
 * - file: The file to upload (images, PDF only, max 10MB)
 * - id: The conversation ID this file belongs to
 *
 * Validation:
 * - MIME type must be image/* or application/pdf
 * - File size must be <= 10MB
 *
 * Returns:
 * - url: Absolute public URL for the uploaded file
 * - filename: Original filename
 * - mediaType: MIME type
 * - size: File size in bytes
 */

import { Effect } from "effect";
import { fileTypeFromBuffer } from "file-type";
import { z } from "zod";

import {
  SchemaError,
  type StorageError,
  ValidationError,
} from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { FileStorageService } from "@/lib/effect/services/FileStorageService";
import {
  isAllowedMimeType,
  KNOWN_TEXT_EXTENSIONS,
  MAX_FILE_SIZE,
  MAX_FILE_SIZE_MB,
} from "@/lib/uploads/config";

// =============================================================================
// Request Schema
// =============================================================================

const UploadRequestSchema = z.object({
  id: z.uuid("id must be a valid UUID"),
});

/**
 * Check whether a buffer looks like valid UTF-8 text content.
 *
 * Rejects binary payloads disguised with text extensions by checking for:
 * - Null bytes (common in binary formats)
 * - High ratio of non-printable/non-whitespace bytes
 * - Invalid UTF-8 sequences (via TextDecoder strict mode)
 *
 * Samples up to 8KB for performance.
 */
function isLikelyText(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return true;

  // Check for null bytes — definitive binary indicator
  const sampleSize = Math.min(bytes.length, 8192);
  for (let i = 0; i < sampleSize; i++) {
    if (bytes[i] === 0x00) return false;
  }

  // Validate UTF-8 encoding (strict mode throws on invalid sequences)
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    decoder.decode(bytes);
  } catch {
    return false;
  }

  // Count non-text bytes (excluding common whitespace: \t, \n, \r)
  let nonTextCount = 0;
  for (let i = 0; i < sampleSize; i++) {
    const byte = bytes[i];
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) {
      nonTextCount++;
    }
  }

  // Reject if more than 5% non-text control characters
  return nonTextCount / sampleSize < 0.05;
}

/**
 * Detect actual MIME type from file bytes using magic numbers.
 * Returns null if type cannot be determined (e.g., plain text files).
 */
async function detectMimeType(
  buffer: ArrayBuffer,
): Promise<{ mime: string; ext: string } | null> {
  const result = await fileTypeFromBuffer(buffer);
  return result ? { mime: result.mime, ext: result.ext } : null;
}

// =============================================================================
// Request Handler
// =============================================================================

function requestHandler(request: Request) {
  return Effect.gen(function* () {
    // Parse multipart form data
    const formData = yield* Effect.tryPromise({
      try: () => request.formData(),
      catch: () =>
        new ValidationError({
          field: "body",
          message: "Invalid multipart form data",
        }),
    });

    // Extract file and id
    const file = formData.get("file");
    const idRaw = formData.get("id");

    // Validate file exists
    if (!file || !(file instanceof File)) {
      return yield* new ValidationError({
        field: "file",
        message: "File is required",
      });
    }

    // Validate file size first (cheap check)
    if (file.size > MAX_FILE_SIZE) {
      return yield* new ValidationError({
        field: "file",
        message: `File size ${(file.size / 1024 / 1024).toFixed(1)}MB exceeds maximum ${MAX_FILE_SIZE_MB}MB`,
      });
    }

    // Detect actual MIME type from file bytes (don't trust client-provided type)
    const buffer = yield* Effect.tryPromise({
      try: () => file.arrayBuffer(),
      catch: () =>
        new ValidationError({
          field: "file",
          message: "Failed to read file",
        }),
    });

    let detectedType = yield* Effect.tryPromise({
      try: () => detectMimeType(buffer),
      catch: () =>
        new ValidationError({
          field: "file",
          message: "Failed to detect file type",
        }),
    });

    // Fallback to extension-based detection for text files (no magic bytes).
    // Validates content is actually valid UTF-8 text to prevent binary payloads
    // disguised with text extensions.
    if (!detectedType && file.name) {
      const lastDot = file.name.lastIndexOf(".");
      if (lastDot !== -1) {
        const ext = file.name.slice(lastDot).toLowerCase();
        const textMime = KNOWN_TEXT_EXTENSIONS[ext];
        if (textMime && isLikelyText(buffer)) {
          detectedType = { mime: textMime, ext: ext.slice(1) };
        }
      }
    }

    // Validate detected MIME type
    if (!detectedType || !isAllowedMimeType(detectedType.mime)) {
      const typeInfo = detectedType?.mime ?? "unknown";
      return yield* new ValidationError({
        field: "file",
        message: `File type "${typeInfo}" is not allowed. Accepted: images, PDF, TXT, MD, CSV, DOCX, XLSX`,
      });
    }

    // Validate id
    const parseResult = UploadRequestSchema.safeParse({ id: idRaw });

    if (!parseResult.success) {
      const issues = parseResult.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));

      return yield* new SchemaError({
        schema: "UploadRequest",
        message: "Invalid request",
        issues,
      });
    }

    const { id } = parseResult.data;

    // Note: We don't validate conversation exists because file upload may happen
    // before the first chat message (which creates the conversation).
    // Orphaned files are cleaned up by the cron job.

    // Save file using FileStorageService with verified data
    const fileStorage = yield* FileStorageService;
    const result = yield* fileStorage
      .save(
        id,
        { name: file.name, size: file.size },
        {
          buffer,
          verifiedMimeType: detectedType.mime,
          extension: `.${detectedType.ext}`,
        },
      )
      .pipe(
        Effect.withSpan("upload.saveFile", {
          attributes: {
            conversationId: id,
            filename: file.name,
            size: file.size,
            detectedType: detectedType.mime,
          },
        }),
      );

    yield* Effect.logInfo("File uploaded", {
      conversationId: id,
      fileId: result.fileId,
      filename: result.filename,
      size: result.size,
    });

    return Response.json({
      url: result.url,
      filename: result.filename,
      mediaType: result.mediaType,
      size: result.size,
    });
  }).pipe(
    Effect.withSpan("upload.request", {
      attributes: { method: "POST", path: "/api/upload" },
    }),
    Effect.annotateLogs({ endpoint: "/api/upload" }),
    Effect.catchTags({
      ValidationError: (e: ValidationError) =>
        Effect.logWarning("Validation error", {
          field: e.field,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message, field: e.field },
              { status: 400 },
            ),
          ),
        ),
      SchemaError: (e: SchemaError) =>
        Effect.logWarning("Schema validation error", {
          schema: e.schema,
          issues: e.issues,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message, issues: e.issues },
              { status: 400 },
            ),
          ),
        ),
      StorageError: (e: StorageError) =>
        Effect.logError("Storage error", {
          operation: e.operation,
          key: e.key,
          message: e.message,
        }).pipe(
          Effect.as(Response.json({ error: e.message }, { status: 500 })),
        ),
    }),
    Effect.catchAllDefect((defect) =>
      Effect.logError("Unexpected error", { defect: String(defect) }).pipe(
        Effect.as(
          Response.json({ error: "Internal server error" }, { status: 500 }),
        ),
      ),
    ),
  );
}

// =============================================================================
// Route Handler
// =============================================================================

export async function POST(request: Request): Promise<Response> {
  return appRuntime.runPromise(requestHandler(request));
}
