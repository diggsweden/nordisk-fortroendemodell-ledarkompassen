/**
 * Masks personal identifiers in user content before it leaves the server.
 *
 * Applied to everything the app sends to Mistral or stores in Valkey: chat
 * text, extracted attachment text, live field state and submitted form data.
 * Each hit becomes a typed placeholder (`[EMAIL]`, `[PERSONAL_ID]`, ...).
 * There is no reverse mapping: none of the forms need these values, so the
 * model works with the placeholder and the original never leaves the browser.
 *
 * Only identifiers with a recognisable shape are covered. Where the format has
 * a check digit it is validated, which keeps dates, amounts, version numbers
 * and regulation references from being masked. Names and street addresses
 * have no such shape and are not detected.
 */

import { PII_PLACEHOLDERS, type PiiKind } from "./pii-placeholders";

export type PiiCounts = Partial<Record<PiiKind, number>>;

// =============================================================================
// Validators
// =============================================================================

const digitsOf = (s: string) => s.replace(/\D/g, "");

function luhnValid(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

function ibanValid(compact: string): boolean {
  if (compact.length < 15 || compact.length > 34) return false;
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const value = Number.parseInt(ch, 36);
    for (const digit of String(value)) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

/** Day and month plausibility; `dayOffset` admits coordination/D-numbers. */
function plausibleDate(day: number, month: number, dayOffset = 0): boolean {
  const d = day > dayOffset && dayOffset > 0 ? day - dayOffset : day;
  return month >= 1 && month <= 12 && d >= 1 && d <= 31;
}

const two = (s: string, at: number) => Number(s.slice(at, at + 2));

/** Swedish personnummer / samordningsnummer: YYMMDD + 4, Luhn over 10 digits. */
function swedishIdValid(match: string): boolean {
  const digits = digitsOf(match);
  const ten = digits.length === 12 ? digits.slice(2) : digits;
  if (digits.length === 12 && !/^(18|19|20)/.test(digits)) return false;
  return plausibleDate(two(ten, 4), two(ten, 2), 60) && luhnValid(ten);
}

/** Norwegian fødselsnummer / D-nummer: DDMMYY + 5, two mod-11 check digits. */
function norwegianIdValid(match: string): boolean {
  const d = [...digitsOf(match)].map(Number);
  if (!plausibleDate(d[0] * 10 + d[1], d[2] * 10 + d[3], 40)) return false;
  const check = (weights: number[]) => {
    const r = 11 - (weights.reduce((sum, w, i) => sum + w * d[i], 0) % 11);
    return r === 11 ? 0 : r;
  };
  return (
    check([3, 7, 6, 1, 8, 9, 4, 5, 2]) === d[9] &&
    check([5, 4, 3, 2, 7, 6, 5, 4, 3, 2]) === d[10]
  );
}

/** Finnish henkilötunnus: DDMMYY, century sign, 3 digits, mod-31 check char. */
function finnishIdValid(match: string): boolean {
  const upper = match.toUpperCase();
  if (!plausibleDate(two(upper, 0), two(upper, 2))) return false;
  const n = Number(upper.slice(0, 6) + upper.slice(7, 10));
  return "0123456789ABCDEFHJKLMNPRSTUVWXY"[n % 31] === upper[10];
}

/** Danish CPR: DDMMYY-NNNN. No check digit since 2007, so date only. */
function danishIdValid(match: string): boolean {
  return plausibleDate(two(match, 0), two(match, 2));
}

/** Icelandic kennitala: DDMMYY + 4, mod-11 check on digit 9, century digit. */
function icelandicIdValid(match: string): boolean {
  const d = [...digitsOf(match)].map(Number);
  if (!plausibleDate(d[0] * 10 + d[1], d[2] * 10 + d[3])) return false;
  if (![8, 9, 0].includes(d[9])) return false;
  const weights = [3, 2, 7, 6, 5, 4, 3, 2];
  const r = 11 - (weights.reduce((sum, w, i) => sum + w * d[i], 0) % 11);
  return (r === 11 ? 0 : r) === d[8];
}

/** Latvian personas kods: DDMMYY + 5 with check digit, or the newer 32xxxx-xxxxx. */
function latvianIdValid(match: string): boolean {
  const digits = digitsOf(match);
  // Post-2017 codes are 32 + random digits with no check digit; only the
  // written form with a separator is distinctive enough to mask.
  if (digits.startsWith("32")) return /\D/.test(match);
  const d = [...digits].map(Number);
  if (!plausibleDate(d[0] * 10 + d[1], d[2] * 10 + d[3])) return false;
  const weights = [1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const r = (1101 - weights.reduce((sum, w, i) => sum + w * d[i], 0)) % 11;
  return r === d[10];
}

// =============================================================================
// Detectors
// =============================================================================

type Detector = {
  kind: PiiKind;
  pattern: RegExp;
  /** Returns the part of the match to mask (a prefix of it), or null. */
  accept: (match: string) => string | null;
};

/**
 * Separators between digit groups: spaces and dashes, including the no-break
 * space, narrow no-break space, non-breaking hyphen and en dash that Word
 * documents and typographic autocorrect produce.
 */
const SEP_CHARS = String.raw` \u00A0\u202F\u2010\u2011\u2013-`;
const S = `[${SEP_CHARS}]`;
const IS_SEPARATOR = new RegExp(S, "u");

/** Not glued to a letter, digit or `+` on the left, nor inside a URL or filename. */
const START = String.raw`(?<![\p{L}\p{N}+=/_])`;
/** Not glued to a letter, digit or `_` on the right. */
const END = String.raw`(?![\p{L}\p{N}_])`;
/** Not starting part-way through a longer run of separated digit groups. */
const NOT_AFTER_GROUP = String.raw`(?<!\p{N}${S}?)`;

const re = (source: string) => new RegExp(source, "gu");

const whole = (valid: (m: string) => boolean) => (m: string) =>
  valid(m) ? m : null;

/**
 * Patterns are greedy over separated digit groups, so a following number
 * (an expiry date, the next table column) can be swept into the match. Keep
 * the longest prefix, cut at a separator, that is still valid.
 */
const longestValidPrefix = (valid: (m: string) => boolean) => (m: string) => {
  for (let end = m.length; end > 0; end--) {
    if (end < m.length && !IS_SEPARATOR.test(m[end])) continue;
    const candidate = m.slice(0, end);
    if (valid(candidate)) return candidate;
  }
  return null;
};

const digitCountBetween = (digits: string, min: number, max: number) =>
  digits.length >= min && digits.length <= max;

/** HHMM-HHMM, e.g. opening hours "0800-1700". */
const TIME_SPAN = new RegExp(String.raw`^\d{4}${S}\d{4}$`, "u");

/** Card number prefixes: Visa, Mastercard, Amex, Discover/Maestro. */
const CARD_PREFIX = /^(?:4|5[1-5]|2[2-7]|3[47]|6)/;

// Order matters: earlier detectors claim their text first, and placeholders
// contain no digits, so later detectors cannot re-match masked text.
const DETECTORS: Detector[] = [
  {
    kind: "email",
    pattern: re(
      String.raw`(?<![\p{L}\p{N}._%+'-])[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}${END}`,
    ),
    accept: (m) => m,
  },
  {
    kind: "iban",
    pattern: re(
      String.raw`${START}[A-Z]{2}\d{2}(?:[ \u00A0]?[A-Z0-9]){11,30}${END}`,
    ),
    // RF creditor references use the same mod-97 check but are not accounts.
    accept: longestValidPrefix(
      (m) => !m.startsWith("RF") && ibanValid(m.replace(/\s/g, "")),
    ),
  },
  {
    kind: "card",
    pattern: re(
      String.raw`${NOT_AFTER_GROUP}${START}(?:\d{13,19}|\d{4}(?:${S}\d{4}){2}${S}\d{1,7}|\d{4}${S}\d{6}${S}\d{5})${END}`,
    ),
    accept: whole((m) => {
      const digits = digitsOf(m);
      return CARD_PREFIX.test(digits) && luhnValid(digits);
    }),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}(?:\d{2})?\d{6}(?:\+|${S})?\d{4}${END}`),
    accept: whole(swedishIdValid),
  },
  {
    kind: "personalId",
    pattern: re(
      String.raw`${START}\d{6}[+A-FU-Y\u2010\u2011\u2013-]\d{3}[0-9A-Y]${END}`,
    ),
    accept: whole(finnishIdValid),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}\d{6}[ \u00A0]?\d{5}${END}`),
    accept: whole(norwegianIdValid),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}\d{6}${S}?\d{5}${END}`),
    accept: whole(latvianIdValid),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}\d{6}${S}?\d{4}${END}`),
    accept: whole(icelandicIdValid),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}\d{6}[\u2010\u2011\u2013-]\d{4}${END}`),
    accept: whole(danishIdValid),
  },
  {
    // International: +46 …, or 0046 … (the 00 form needs a separator after
    // the country code, so plain numbers starting 00 are left alone).
    kind: "phone",
    pattern: re(
      String.raw`${NOT_AFTER_GROUP}(?<![\p{L}\p{N}=/_])(?:\+[1-9]\d{0,2}|00[1-9]\d{0,2}(?=${S}))(?:${S}?\(?\d{1,4}\)?){1,6}${END}`,
    ),
    accept: longestValidPrefix((m) =>
      digitCountBetween(digitsOf(m).replace(/^00/, ""), 8, 15),
    ),
  },
  {
    // National: 0 + area code (never 00), optionally in parentheses.
    kind: "phone",
    pattern: re(
      String.raw`${NOT_AFTER_GROUP}${START}\(?0[1-9]\d{0,2}\)?(?:${S}?\d{2,4}){1,5}${END}`,
    ),
    accept: longestValidPrefix(
      (m) => digitCountBetween(digitsOf(m), 8, 11) && !TIME_SPAN.test(m),
    ),
  },
];

// =============================================================================
// Public API
// =============================================================================

/**
 * Replaces each accepted match, rescanning from just after the placeholder so
 * an identifier that directly follows a masked one is still found.
 */
function applyDetector(
  text: string,
  { kind, pattern, accept }: Detector,
  counts: PiiCounts,
): string {
  let out = text;
  let from = 0;
  for (;;) {
    pattern.lastIndex = from;
    const match = pattern.exec(out);
    if (!match) return out;
    const hit = accept(match[0]);
    if (hit === null) {
      from = match.index + 1;
      continue;
    }
    const placeholder = PII_PLACEHOLDERS[kind];
    out =
      out.slice(0, match.index) +
      placeholder +
      out.slice(match.index + hit.length);
    from = match.index + placeholder.length;
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
}

/** Masks personal identifiers in `text` and counts what was masked. */
export function maskPii(text: string): { text: string; counts: PiiCounts } {
  const counts: PiiCounts = {};
  let masked = text;
  for (const detector of DETECTORS) {
    masked = applyDetector(masked, detector, counts);
  }
  return { text: masked, counts };
}

/** Adds `from`'s counts into `into`. */
export function addPiiCounts(into: PiiCounts, from: PiiCounts): void {
  for (const [kind, n] of Object.entries(from) as [PiiKind, number][]) {
    into[kind] = (into[kind] ?? 0) + n;
  }
}

/**
 * Masks every string inside a JSON-like value (form data, field state).
 * Non-string leaves are returned as-is.
 */
export function maskPiiDeep<T>(value: T): { value: T; counts: PiiCounts } {
  const counts: PiiCounts = {};
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const result = maskPii(v);
      addPiiCounts(counts, result.counts);
      return result.text;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v !== null && typeof v === "object") {
      return Object.fromEntries(
        Object.entries(v).map(([key, inner]) => [key, walk(inner)]),
      );
    }
    return v;
  };
  return { value: walk(value) as T, counts };
}

/** Total number of identifiers in a count map. */
export function totalMasked(counts: PiiCounts): number {
  return Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);
}
