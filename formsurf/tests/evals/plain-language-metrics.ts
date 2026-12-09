/**
 * Deterministic plain-language counts over a report's model-written
 * strings, for comparing prompt variants. A model judge passed seeded
 * faults it was shown (plain language as R5 in the reviewer, 0 of 6), so
 * the evals count instead: these numbers are cheap, reproducible and
 * comparable across runs, which a verdict is not.
 */
import { WORD_LISTS } from "@/forms/hcg-self-assessment/analysis-register";
import { modelStrings } from "@/forms/hcg-self-assessment/analysis-review";
import { plainLanguageWords } from "@/lib/ai/plain-language";

/** A sentence longer than this counts as long (Språkrådet, KS, Klarspråk). */
export const LONG_SENTENCE_WORDS = 25;

export type PlainLanguageMetrics = {
  readonly sentences: number;
  readonly averageWords: number;
  readonly longSentences: number;
  readonly longestWords: number;
  /** Word-list entries the text uses, with how often. */
  readonly wordListHits: readonly {
    readonly word: string;
    readonly count: number;
  }[];
  /** Another language's openers in the text ("Era svar" in a Norwegian report), with how often. */
  readonly foreignPhrases: readonly {
    readonly phrase: string;
    readonly count: number;
  }[];
};

const firstTwoWords = (phrase: string) =>
  phrase.split(/\s+/).slice(0, 2).join(" ").replace(/,$/, "");

/**
 * The first two words of every other language's openers, which is where a
 * leak shows ("Era svar tyder på at dere …"). Markers the report language
 * shares ("Det kan") are dropped.
 */
function foreignMarkers(locale: string): readonly string[] {
  const markersOf = (code: string) => {
    const list = WORD_LISTS[code];
    if (!list) return [];
    const p = list.phrases;
    return [...list.openers, p.answered, p.readAcross, p.notShown].map(
      firstTwoWords,
    );
  };
  const own = new Set(markersOf(locale).map((m) => m.toLowerCase()));
  const foreign = Object.keys(WORD_LISTS)
    .filter((code) => code !== locale)
    .flatMap(markersOf)
    .filter((m) => !own.has(m.toLowerCase()));
  return [...new Set(foreign)];
}

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One pattern per word-list entry: "a / b" is two entries; entries with a
 * placeholder (X, Y) or an annotation in parentheses cannot be matched as
 * text and are skipped. A single word matches its own inflections (a verb's
 * final -e dropped, then a Scandinavian ending), never a longer word built
 * on it: "medvirke" counts "medvirker", not the established noun
 * "brukermedvirkning".
 */
function wordPatterns(
  locale: string,
): readonly { word: string; pattern: RegExp }[] {
  return plainLanguageWords(locale)
    .flatMap(({ avoid }) => avoid.split(" / "))
    .map((word) => word.trim())
    .filter((word) => word.length > 0 && !/\b[XY]\b|\(/.test(word))
    .map((word) => {
      const single = !word.includes(" ") && !word.includes(".");
      const stem = single && word.length > 5 ? word.replace(/e$/, "") : word;
      const tail = single
        ? "(?:e|er|es|et|te|de|r|t|d|ende|en|ene|a)?(?!\\p{L})"
        : "(?!\\p{L})";
      return {
        word,
        pattern: new RegExp(`(?<!\\p{L})${escapeRegExp(stem)}${tail}`, "giu"),
      };
    });
}

const words = (sentence: string) =>
  sentence.split(/\s+/).filter((w) => /\p{L}|\d/u.test(w)).length;

export function plainLanguageMetrics(
  report: unknown,
  locale: string,
): PlainLanguageMetrics {
  const text = modelStrings(report)
    .map((s) => s.text)
    .join("\n");
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map(words)
    .filter((n) => n > 2);
  const total = sentences.reduce((sum, n) => sum + n, 0);
  return {
    sentences: sentences.length,
    averageWords: sentences.length === 0 ? 0 : total / sentences.length,
    longSentences: sentences.filter((n) => n > LONG_SENTENCE_WORDS).length,
    longestWords: Math.max(0, ...sentences),
    wordListHits: wordPatterns(locale)
      .map(({ word, pattern }) => ({
        word,
        count: text.match(pattern)?.length ?? 0,
      }))
      .filter(({ count }) => count > 0),
    foreignPhrases: foreignMarkers(locale)
      .map((phrase) => ({
        phrase,
        count:
          text.match(
            new RegExp(`(?<!\\p{L})${escapeRegExp(phrase)}(?!\\p{L})`, "giu"),
          )?.length ?? 0,
      }))
      .filter(({ count }) => count > 0),
  };
}
