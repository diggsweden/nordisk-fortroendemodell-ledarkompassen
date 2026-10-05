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

/** Latvian personas kods: DDMMYY + 5 with check digit, or the newer 32xxxx. */
function latvianIdValid(match: string): boolean {
  const digits = digitsOf(match);
  if (digits.startsWith("32")) return true;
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

const whole = (valid: (m: string) => boolean) => (m: string) =>
  valid(m) ? m : null;

const withDigitCount = (min: number, max: number) => (m: string) => {
  const count = digitsOf(m).length;
  return count >= min && count <= max ? m : null;
};

/** Not glued to a letter, digit or `+` on the left. */
const START = String.raw`(?<![\p{L}\p{N}+])`;
/** Not glued to a letter or digit on the right. */
const END = String.raw`(?![\p{L}\p{N}])`;
/** Not part of a longer run of separated digit groups. */
const NOT_AFTER_GROUP = String.raw`(?<!\p{N}[ -]?)`;
const NOT_BEFORE_GROUP = String.raw`(?![ -]?\p{N})`;

const re = (source: string) => new RegExp(source, "gu");

// Order matters: earlier detectors claim their text first, and placeholders
// contain no digits, so later detectors cannot re-match masked text.
const DETECTORS: Detector[] = [
  {
    kind: "email",
    pattern: re(
      String.raw`(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}${END}`,
    ),
    accept: (m) => m,
  },
  {
    kind: "iban",
    pattern: re(String.raw`${START}[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}${END}`),
    // Greedy over spaced groups, so a trailing word in capitals can be swept
    // in; keep the longest space-delimited prefix whose checksum holds.
    accept: (m) => {
      const groups = m.split(" ");
      for (let k = groups.length; k > 0; k--) {
        const candidate = groups.slice(0, k).join(" ");
        if (ibanValid(candidate.replace(/ /g, ""))) return candidate;
      }
      return null;
    },
  },
  {
    kind: "card",
    pattern: re(
      String.raw`${NOT_AFTER_GROUP}${START}(?:\d{13,19}|\d{4}(?:[ -]\d{4}){2}[ -]\d{1,7}|\d{4}[ -]\d{6}[ -]\d{5})${NOT_BEFORE_GROUP}${END}`,
    ),
    accept: whole((m) => luhnValid(digitsOf(m))),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}(?:\d{2})?\d{6}[-+]?\d{4}${END}`),
    accept: whole(swedishIdValid),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}\d{6}[-+A-FU-Y]\d{3}[0-9A-Y]${END}`),
    accept: whole(finnishIdValid),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}\d{6} ?\d{5}${END}`),
    accept: whole(norwegianIdValid),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}\d{6}-?\d{5}${END}`),
    accept: whole(latvianIdValid),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}\d{6}-?\d{4}${END}`),
    accept: whole(icelandicIdValid),
  },
  {
    kind: "personalId",
    pattern: re(String.raw`${START}\d{6}-\d{4}${END}`),
    accept: whole(danishIdValid),
  },
  {
    kind: "phone",
    pattern: re(
      String.raw`${NOT_AFTER_GROUP}(?<![\p{L}\p{N}])\+\d{1,3}(?:[ -]?\(?\d{1,4}\)?){1,6}${END}`,
    ),
    accept: withDigitCount(8, 15),
  },
  {
    kind: "phone",
    pattern: re(
      String.raw`${NOT_AFTER_GROUP}${START}0\d{1,3}(?:[ -]?\d{2,4}){1,4}${NOT_BEFORE_GROUP}${END}`,
    ),
    accept: withDigitCount(8, 11),
  },
];

// =============================================================================
// Public API
// =============================================================================

/** Masks personal identifiers in `text` and counts what was masked. */
export function maskPii(text: string): { text: string; counts: PiiCounts } {
  const counts: PiiCounts = {};
  let masked = text;
  for (const { kind, pattern, accept } of DETECTORS) {
    masked = masked.replace(pattern, (match) => {
      const hit = accept(match);
      if (hit === null) return match;
      counts[kind] = (counts[kind] ?? 0) + 1;
      return PII_PLACEHOLDERS[kind] + match.slice(hit.length);
    });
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
