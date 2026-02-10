/**
 * Content validation for text file uploads.
 *
 * Used by the upload route to reject binary payloads disguised with text extensions.
 */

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
export function isLikelyText(buffer: ArrayBuffer): boolean {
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
