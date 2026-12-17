/**
 * The secret that lets the PDF printer's own request for a print page
 * (`/[locale]/print/…`) through the password gate.
 *
 * PdfPrintService fetches the print page from this same server over
 * loopback; the proxy lets a request carrying the secret reach print pages,
 * and nothing else, without a login. The value is derived from AUTH_SECRET
 * (which the gate needs anyway), so there is nothing extra to configure, and
 * a leaked print secret does not reveal the key that signs login tokens.
 */
import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

export const PRINT_SECRET_HEADER = "x-print-secret";

/** The secret, or undefined when AUTH_SECRET is unset (no gate to pass). */
export function printSecret(): string | undefined {
  const authSecret = process.env.AUTH_SECRET;
  if (!authSecret) return undefined;
  return createHmac("sha256", authSecret).update("print-page").digest("hex");
}

/** Whether a request header value is the print secret. */
export function isPrintSecret(value: string | null): boolean {
  const expected = printSecret();
  if (!value || !expected) return false;
  const given = Buffer.from(value);
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
