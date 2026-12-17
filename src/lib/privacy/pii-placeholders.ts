/**
 * The placeholders pii-masking.ts substitutes for personal identifiers.
 *
 * Kept apart from the detectors so client code can recognise a placeholder
 * without bundling them (their lookbehind regexes need Safari 16.4+).
 */

export type PiiKind = "personalId" | "email" | "phone" | "iban" | "card";

export const PII_PLACEHOLDERS: Record<PiiKind, string> = {
  personalId: "[PERSONAL_ID]",
  email: "[EMAIL]",
  phone: "[PHONE]",
  iban: "[IBAN]",
  card: "[CARD]",
};

const PLACEHOLDER_PATTERN = /\[(?:PERSONAL_ID|EMAIL|PHONE|IBAN|CARD)\]/;

/** True when a value (or any string in an array) holds a masking placeholder. */
export function containsPiiPlaceholder(value: unknown): boolean {
  if (typeof value === "string") return PLACEHOLDER_PATTERN.test(value);
  if (Array.isArray(value)) return value.some(containsPiiPlaceholder);
  return false;
}
