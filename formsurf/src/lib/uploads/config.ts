/**
 * Shared upload configuration for client and server.
 *
 * Used by:
 * - PromptInput (client-side accept attribute)
 * - app/actions/upload.ts (server-side validation)
 */

/**
 * Allowed MIME types for file uploads.
 * Server validates using magic byte detection.
 */
export const ALLOWED_MIME_TYPES = [
  // Images
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  // Documents
  "application/pdf",
  // Text
  "text/plain",
  "text/markdown",
  "text/csv",
  // Office
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

/**
 * Accept string for HTML file input.
 * Uses image/* pattern for broad image support.
 */
export const UPLOAD_ACCEPT =
  "image/*,application/pdf,.txt,.md,.csv,.docx,.xlsx";

/**
 * Maximum file size in bytes (10 MB).
 */
export const MAX_FILE_SIZE = 10 * 1024 * 1024;

/**
 * Maximum file size formatted for display.
 */
export const MAX_FILE_SIZE_MB = MAX_FILE_SIZE / 1024 / 1024;

/**
 * Extension-based fallback for text files that lack magic bytes.
 * Used when file-type detection returns null.
 */
export const KNOWN_TEXT_EXTENSIONS: Record<string, string> = {
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
};

/**
 * MIME types that require server-side text extraction before sending to the LLM.
 * These file parts are converted from FilePart to TextPart in the chat route.
 */
export const TEXT_EXTRACTABLE_MIME_TYPES = new Set([
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/pdf",
]);

/**
 * Check if a MIME type is allowed.
 * Accepts exact matches or any image/* type.
 */
export function isAllowedMimeType(type: string): boolean {
  if (
    ALLOWED_MIME_TYPES.includes(type as (typeof ALLOWED_MIME_TYPES)[number])
  ) {
    return true;
  }
  // Allow any image/* type for broader compatibility
  if (type.startsWith("image/")) {
    return true;
  }
  return false;
}
