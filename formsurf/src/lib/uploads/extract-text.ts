/**
 * Text extraction from uploaded files.
 *
 * Converts file bytes to plain text for LLM consumption.
 * Supports text/* types (decoded as UTF-8) and Office formats (.docx, .xlsx)
 * via officeparser.
 *
 * Security:
 * - Office parsing has a timeout to prevent DoS from malicious documents
 * - Text output is truncated to prevent context budget overrun
 *
 * Pure function — no Effect dependency.
 */

import { parseOffice } from "officeparser";

/** Maximum extracted text size in bytes (~100 KB). */
const MAX_TEXT_BYTES = 100 * 1024;

/** Timeout for office document parsing (ms). */
const OFFICE_PARSE_TIMEOUT_MS = 10_000;

const TRUNCATION_NOTE = "\n\n[Document truncated — content exceeded 100 KB]";

/**
 * Parse an Office document with a timeout guard.
 *
 * Rejects if parsing takes longer than OFFICE_PARSE_TIMEOUT_MS to protect
 * against zip-bomb-like payloads or highly complex documents.
 *
 * Limitation: officeparser does not support AbortSignal, so a timed-out parse
 * may continue burning CPU in the background until it finishes. The 10MB upload
 * cap bounds the worst-case work. For stronger isolation, consider moving parsing
 * to a worker thread that can be terminated.
 */
async function parseOfficeWithTimeout(data: Buffer): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Office document parsing timed out"));
    }, OFFICE_PARSE_TIMEOUT_MS);

    parseOffice(data)
      .then((ast) => ast.to("text"))
      .then((res) => {
        clearTimeout(timer);
        resolve(res.value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Extract readable text from a file.
 *
 * @param data - Raw file bytes
 * @param mimeType - Verified MIME type of the file
 * @returns Extracted text (truncated if too long)
 * @throws On parse failure or timeout
 */
export async function extractText(
  data: Uint8Array,
  mimeType: string,
): Promise<string> {
  let text: string;

  if (mimeType.startsWith("text/")) {
    text = new TextDecoder().decode(data);
  } else {
    text = await parseOfficeWithTimeout(Buffer.from(data));
  }

  if (text.length > MAX_TEXT_BYTES) {
    return text.slice(0, MAX_TEXT_BYTES) + TRUNCATION_NOTE;
  }

  return text;
}
