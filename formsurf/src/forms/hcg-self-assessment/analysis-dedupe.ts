/**
 * Repetition the reader would notice, removed after the report is assembled.
 *
 * Every answer is already quoted once, by code, in its principle's
 * observations. The model then quotes answers again in its own prose, and the
 * synthesis pass sometimes copies a per-principle discussion point verbatim
 * into the collected section. Independent readers of the sample reports
 * flagged both: the same sentence printed two or three times, and a
 * "Samlade punkter" section that re-runs points the reader has just read.
 *
 * Only exact repeats go. A sentence that is all a text has stays, and the
 * code-written observations are never touched — they are the report's
 * evidence, and each of them appears once by construction.
 */

import type { HCGAnalysisReport } from "./report-schema";

/** A quoted answer as code writes it: "Ni har svarat ”…”", "Dere har svart «…»", … */
const QUOTED_ANSWER =
  /\p{L}+ har (?:svarat|svart|svaret|inte (?:besvarat|svarat|tagit ställning|tatt stilling|taget stilling))|you (?:have )?answered|did not answer/iu;

/** Sentence spans of `text`, split at terminators, quoted terminators included. */
function sentencesOf(text: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let start = 0;
  const pattern = /[.!?]["”»“]?(?=\s|$)/gu;
  for (const match of text.matchAll(pattern)) {
    const end = (match.index ?? 0) + match[0].length;
    const span = { start, end };
    if (text.slice(span.start, span.end).trim().length > 0) spans.push(span);
    start = end + 1;
  }
  if (start < text.length && text.slice(start).trim().length > 0) {
    spans.push({ start, end: text.length });
  }
  return spans;
}

const normalise = (text: string) =>
  text
    .toLowerCase()
    .replace(/[”“"«»]/g, "")
    .replace(/[\s.,;:!?]+/g, " ")
    .trim();

/**
 * Long enough that printing it twice is padding rather than a turn of
 * phrase. Quoted answers are deduplicated whatever their length.
 */
const REPEAT_MIN = 60;

/**
 * `text` without the sentences `seen` already holds — every quoted answer,
 * and any other sentence long enough to notice — and with the sentences it
 * keeps added to `seen`. `nothingNew` says every sentence in it was a repeat:
 * the caller keeps such a text where it has no choice (a repeat beats an
 * empty bullet) and drops the whole item where it can.
 */
function dedupeText(
  text: string,
  seen: Set<string>,
): { readonly text: string; readonly nothingNew: boolean } {
  const spans = sentencesOf(text);
  const quotes = spans.filter((span) => {
    const sentence = text.slice(span.start, span.end);
    return QUOTED_ANSWER.test(sentence) || sentence.trim().length >= REPEAT_MIN;
  });
  if (quotes.length === 0) return { text, nothingNew: false };
  const drop = quotes.filter((span) =>
    seen.has(normalise(text.slice(span.start, span.end))),
  );
  for (const span of quotes)
    seen.add(normalise(text.slice(span.start, span.end)));
  if (drop.length === 0) return { text, nothingNew: false };
  if (drop.length === spans.length) return { text, nothingNew: true };
  let out = text;
  for (const span of [...drop].reverse()) {
    out =
      `${out.slice(0, span.start)}${out.slice(span.end).trimStart()}`.trimEnd();
  }
  return { text: out, nothingNew: false };
}

/** `text` with the repeats removed, keeping it whole when all of it repeats. */
const withoutSeenQuotes = (text: string, seen: Set<string>): string =>
  dedupeText(text, seen).text;

/** The report with repeated quotes and copied discussion points removed. */
export function dedupeReport(report: HCGAnalysisReport): HCGAnalysisReport {
  const seen = new Set<string>();
  const summary = report.assessmentSummary;
  const assessmentSummary = {
    ...summary,
    keyStrengths: summary.keyStrengths.map((item) =>
      withoutSeenQuotes(item, seen),
    ),
    keyGaps: summary.keyGaps.map((item) => withoutSeenQuotes(item, seen)),
    overallRecommendation: withoutSeenQuotes(
      summary.overallRecommendation,
      seen,
    ),
  };

  const points = new Set<string>();
  const areaAssessments = report.areaAssessments.map((area) => ({
    ...area,
    summary: withoutSeenQuotes(area.summary, seen),
    recommendations: area.recommendations.map((point) => {
      points.add(normalise(point.title));
      return {
        ...point,
        description: withoutSeenQuotes(point.description, seen),
      };
    }),
  }));

  // A collected point the reader has already read, whatever its title says,
  // is dropped whole: the section is there to gather what spans principles,
  // not to run the per-principle points again.
  const implementationRecommendations = report.implementationRecommendations
    .map((category) => ({
      ...category,
      actions: category.actions
        .filter((action) => !points.has(normalise(action.title)))
        .map((action) => ({
          action,
          body: dedupeText(action.description, seen),
        }))
        .filter(({ body }) => !body.nothingNew)
        .map(({ action, body }) => ({ ...action, description: body.text })),
    }))
    .filter((category) => category.actions.length > 0);

  return {
    ...report,
    assessmentSummary,
    areaAssessments,
    implementationRecommendations,
  };
}
