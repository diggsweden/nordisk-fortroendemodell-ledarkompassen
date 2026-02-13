/**
 * Content validation for text file uploads.
 *
 * Used by the upload route to reject binary payloads disguised with text extensions.
 */

/**
 * Check whether a buffer contains valid UTF-8 text.
 *
 * Uses strict TextDecoder to reject any buffer with invalid UTF-8 sequences.
 * This implicitly rejects most binary payloads since they contain byte sequences
 * that aren't valid UTF-8 (null bytes, invalid continuation bytes, etc.).
 */
export function isValidUtf8(data: Uint8Array): boolean {
  if (data.byteLength === 0) return true;

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
}
