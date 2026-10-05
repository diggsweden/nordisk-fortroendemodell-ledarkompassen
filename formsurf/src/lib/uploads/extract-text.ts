/**
 * Text extraction from uploaded files.
 *
 * Converts file bytes to plain text for LLM consumption.
 * Supports text/* types (decoded as UTF-8) and PDF, .docx and .xlsx via
 * officeparser.
 *
 * Security:
 * - Office parsing has a timeout to prevent DoS from malicious documents
 * - Decompression and pdf.js memory are capped below officeparser's defaults
 * - Text output is truncated to prevent context budget overrun
 *
 * Pure function — no Effect dependency.
 */

import { type OfficeParserConfig, parseOffice } from "officeparser";

/** Maximum extracted text size in bytes (~100 KB). */
const MAX_TEXT_BYTES = 100 * 1024;

/** Timeout for office document parsing (ms). */
const OFFICE_PARSE_TIMEOUT_MS = 10_000;

const TRUNCATION_NOTE = "\n\n[Document truncated — content exceeded 100 KB]";

/**
 * Uploads are capped at 10 MB and only ~100 KB of text is kept, so these sit
 * well under officeparser's defaults (512 MB uncompressed, 1 GB per pdf.js
 * process). pdf.js runs in child processes, capped by
 * OFFICEPARSER_PDF_MAX_PROCESSES (patches/officeparser@*.patch, set in
 * .environment); count x heap is what a burst of hostile PDFs can take.
 */
const PARSER_CONFIG = {
  decompressionLimits: { maxUncompressedBytes: 128 * 1024 * 1024 },
  pdfParserConfig: { processMemoryMb: 192, extractTextColor: false },
} satisfies OfficeParserConfig;

/**
 * PDFs as flowing text, not officeparser's default page-faithful grid: the
 * grid pads PDF pages with spaces, which spends the text budget on whitespace.
 * DOCX and XLSX keep the default, which keeps table rows together.
 */
const PDF_TEXT_CONFIG = { textConfig: { preserveLayout: false } };

/**
 * Parse an Office document with a timeout guard.
 *
 * Rejects if parsing takes longer than OFFICE_PARSE_TIMEOUT_MS to protect
 * against zip-bomb-like payloads or highly complex documents.
 *
 * On timeout the abort signal ends a PDF's pdf.js process. DOCX and XLSX
 * markup is read synchronously, so a timed-out parse of those may continue
 * burning CPU until it finishes; the decompression limits and the 10 MB
 * upload cap bound that work.
 */
async function parseOfficeWithTimeout(
  data: Buffer,
  mimeType: string,
): Promise<string> {
  const textConfig =
    mimeType === "application/pdf" ? PDF_TEXT_CONFIG : undefined;

  return new Promise<string>((resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error("Office document parsing timed out"));
    }, OFFICE_PARSE_TIMEOUT_MS);

    parseOffice(data, { ...PARSER_CONFIG, abortSignal: controller.signal })
      .then((ast) => ast.to("text", textConfig))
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
    text = await parseOfficeWithTimeout(Buffer.from(data), mimeType);
  }

  if (text.length > MAX_TEXT_BYTES) {
    return text.slice(0, MAX_TEXT_BYTES) + TRUNCATION_NOTE;
  }

  return text;
}
