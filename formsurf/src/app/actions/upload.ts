"use server";

/**
 * Server Action for file uploads.
 *
 * Replaces the /api/upload route handler with a server action that benefits
 * from built-in CSRF protection and avoids a separate API endpoint.
 *
 * Accepts multipart FormData with:
 * - file: The file to upload (images, PDF, text, office docs, max 10MB)
 * - id: The conversation ID this file belongs to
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
import { isValidUtf8 } from "@/lib/uploads/validate-text";

// =============================================================================
// Types
// =============================================================================

export type UploadResult =
  | {
      success: true;
      url: string;
      filename: string;
      mediaType: string;
      size: number;
    }
  | {
      success: false;
      /** i18n error key under common.errors (e.g. "UPLOAD_TOO_LARGE"). */
      errorKey: string;
      /** Optional interpolation params for the error message. */
      errorParams?: Record<string, string | number>;
      /** HTTP-equivalent status code for client-side error handling. */
      status: 400 | 422 | 500;
    };

// =============================================================================
// Schema
// =============================================================================

const UploadRequestSchema = z.object({
  id: z.uuid("id must be a valid UUID"),
});

// =============================================================================
// Utilities
// =============================================================================

/**
 * Detect actual MIME type from file bytes using magic numbers.
 * Returns null if type cannot be determined (e.g., plain text files).
 */
async function detectMimeType(
  data: Uint8Array,
): Promise<{ mime: string; ext: string } | null> {
  const result = await fileTypeFromBuffer(data);
  return result ? { mime: result.mime, ext: result.ext } : null;
}

// =============================================================================
// Effect Program
// =============================================================================

function uploadProgram(formData: FormData) {
  return Effect.gen(function* () {
    // Extract file and id
    const file = formData.get("file");
    const idRaw = formData.get("id");

    // Validate file exists
    if (!file || !(file instanceof File)) {
      return yield* new ValidationError({
        field: "file",
        message: "UPLOAD_FILE_REQUIRED",
      });
    }

    // Validate file size first (cheap check)
    if (file.size > MAX_FILE_SIZE) {
      return yield* new ValidationError({
        field: "file",
        message: "UPLOAD_TOO_LARGE",
        value: { maxSize: MAX_FILE_SIZE_MB },
      });
    }

    // Read file bytes once at the boundary — everything downstream uses Uint8Array.
    const buffer = yield* Effect.tryPromise({
      try: async () => new Uint8Array(await file.arrayBuffer()),
      catch: () =>
        new ValidationError({
          field: "file",
          message: "UPLOAD_READ_FAILED",
        }),
    });

    let detectedType = yield* Effect.tryPromise({
      try: () => detectMimeType(buffer),
      catch: () =>
        new ValidationError({
          field: "file",
          message: "UPLOAD_DETECTION_FAILED",
        }),
    });

    // No magic bytes → not a known binary format.
    // If the extension is a known text type and the content is valid UTF-8,
    // accept it as text. Extension check is cheap; UTF-8 only runs if needed.
    if (!detectedType) {
      const ext = file.name?.slice(file.name.lastIndexOf(".")).toLowerCase();
      const textMime = ext ? KNOWN_TEXT_EXTENSIONS[ext] : undefined;
      if (textMime && isValidUtf8(buffer)) {
        detectedType = { mime: textMime, ext: ext.slice(1) };
      }
    }

    // TODO: REMOVE — temporary rejection for testing 422 error UI
    if (
      detectedType?.mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      return {
        success: false as const,
        errorKey: "UPLOAD_EXTRACTION_FAILED",
        status: 422 as const,
      };
    }

    // Validate detected MIME type
    if (!detectedType || !isAllowedMimeType(detectedType.mime)) {
      return yield* new ValidationError({
        field: "file",
        message: "UPLOAD_TYPE_NOT_ALLOWED",
      });
    }

    // Validate id
    const parseResult = UploadRequestSchema.safeParse({ id: idRaw });

    if (!parseResult.success) {
      return yield* new SchemaError({
        schema: "UploadRequest",
        message: "UPLOAD_INVALID_ID",
      });
    }

    // Note: We don't validate conversation exists because file upload may happen
    // before the first chat message (which creates the conversation).
    // Orphaned files are cleaned up by the cron job.

    const { id } = parseResult.data;

    // Save file — the service handles text extraction for office files internally.
    const fileStorage = yield* FileStorageService;
    const result = yield* fileStorage.save(
      id,
      { name: file.name, size: file.size },
      {
        buffer,
        verifiedMimeType: detectedType.mime,
        extension: `.${detectedType.ext}`,
      },
    );

    return {
      success: true as const,
      url: result.url,
      filename: result.filename,
      mediaType: result.mediaType,
      size: result.size,
    };
  }).pipe(
    Effect.catchTags({
      ValidationError: (e: ValidationError) =>
        Effect.succeed({
          success: false as const,
          errorKey: e.message,
          errorParams: e.value as Record<string, string | number> | undefined,
          status: 400 as const,
        }),
      SchemaError: (e: SchemaError) =>
        Effect.succeed({
          success: false as const,
          errorKey: e.message,
          status: 400 as const,
        }),
      StorageError: (e: StorageError) =>
        Effect.succeed(
          e.key === "extraction"
            ? {
                success: false as const,
                errorKey: "UPLOAD_EXTRACTION_FAILED" as const,
                status: 422 as const,
              }
            : {
                success: false as const,
                errorKey: "UPLOAD_FAILED" as const,
                status: 500 as const,
              },
        ),
    }),
    Effect.catchAllDefect((defect) =>
      Effect.logError("Unexpected upload error", {
        defect: String(defect),
      }).pipe(
        Effect.as({
          success: false as const,
          errorKey: "UPLOAD_FAILED" as const,
          status: 500 as const,
        }),
      ),
    ),
    Effect.withSpan("upload.action"),
  );
}

// =============================================================================
// Delete
// =============================================================================

export type DeleteResult =
  | { success: true }
  | { success: false; error: string };

function deleteProgram(url: string, conversationId: string) {
  return Effect.gen(function* () {
    const fileStorage = yield* FileStorageService;
    yield* fileStorage.deleteFile(url, conversationId);
    return { success: true as const };
  }).pipe(
    Effect.catchTags({
      NotFoundError: () => Effect.succeed({ success: true as const }),
      StorageError: (e: StorageError) =>
        Effect.succeed({
          success: false as const,
          error: e.message,
        }),
    }),
    Effect.catchAllDefect((defect) =>
      Effect.logError("Unexpected delete error", {
        defect: String(defect),
      }).pipe(
        Effect.as({
          success: false as const,
          error: "Internal server error",
        }),
      ),
    ),
    Effect.withSpan("delete.action"),
  );
}

// =============================================================================
// Server Actions
// =============================================================================

export async function uploadFile(formData: FormData): Promise<UploadResult> {
  return appRuntime.runPromise(uploadProgram(formData));
}

export async function deleteUploadedFile(
  url: string,
  conversationId: string,
): Promise<DeleteResult> {
  return appRuntime.runPromise(deleteProgram(url, conversationId));
}
