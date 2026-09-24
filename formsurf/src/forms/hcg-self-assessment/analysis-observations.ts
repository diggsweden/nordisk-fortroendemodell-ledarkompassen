/**
 * Observations: what the report states about the answers, written by code.
 *
 * The submission carries a ready-made evidence sentence per option question
 * (what the respondents chose, quoted with the question, or that they left
 * it blank). Each principle's `keyObservations` are those sentences in form
 * order, so every statement of fact about an answer in the report is true by
 * construction, and the model writes only the interpretation around them.
 * The same walk marks whether a principle was answered at all; the renderers
 * show "not answered" instead of a level, a risk and a score when it was not.
 *
 * Pure functions, no `server-only` import, so they are unit-tested directly.
 */
import type {
  AnalysisSubmission,
  AnswerState,
} from "@/lib/effect/services/analysis-submission";
import { HCG_NOT_RELEVANT_VALUE } from "./analysis-submission-policy";
import { HCG_PRINCIPLES } from "./query-planner";

/**
 * Answer states that are an answer the respondents gave — "don't know"
 * (skipped) and "not relevant" (an untagged named option) included, since
 * those are answers too.
 */
const CHOSEN = new Set<AnswerState>([
  "yes",
  "no",
  "low",
  "neutral",
  "high",
  "choice",
  "skipped",
]);

/**
 * The evidence sentences of one principle's option questions, in form order:
 * what the respondents chose, quoted with the question, and which questions
 * they left blank. Free text has no sentence and is left to the summary.
 */
export function observationsFor(
  submission: AnalysisSubmission | undefined,
  sectionKey: string,
): string[] {
  const section = submission?.sections.find((s) => s.sectionKey === sectionKey);
  if (!section) return [];
  return section.answers.flatMap((a) => (a.evidence ? [a.evidence] : []));
}

const sectionKeyFor = (areaNumber: number): string | undefined =>
  HCG_PRINCIPLES.find((p) => p.number === areaNumber)?.tag;

/**
 * True when some question of this principle has a chosen answer. A principle
 * with none has nothing to estimate a level, a risk or a score from.
 */
function answeredIn(
  submission: AnalysisSubmission | undefined,
  sectionKey: string,
): boolean {
  const section = submission?.sections.find((s) => s.sectionKey === sectionKey);
  return section?.answers.some((a) => CHOSEN.has(a.state)) ?? false;
}

/**
 * True when the principle has option questions and every one of them was
 * answered "not relevant". The respondents have said the principle does not
 * apply to their initiative; there is nothing to assess, and asking the
 * model to assess it anyway produced a low score and gaps inferred from an
 * answer that was not a gap.
 */
export function notRelevantIn(
  submission: AnalysisSubmission | undefined,
  sectionKey: string,
): boolean {
  const section = submission?.sections.find((s) => s.sectionKey === sectionKey);
  if (!section) return false;
  const options = section.answers.filter((a) => a.state !== "text");
  return (
    options.length > 0 &&
    options.every((a) => a.value === HCG_NOT_RELEVANT_VALUE)
  );
}

/** The tags of the principles the respondents answered "not relevant" throughout. */
export const notRelevantPrinciples = (
  submission: AnalysisSubmission | undefined,
): ReadonlySet<string> =>
  new Set(
    HCG_PRINCIPLES.filter((p) => notRelevantIn(submission, p.tag)).map(
      (p) => p.tag,
    ),
  );

/**
 * Each area with its `keyObservations` written from its principle's answers,
 * and whether that principle was answered at all. A principle answered "not
 * relevant" throughout is marked so and counts as not answered: no level,
 * risk or score is shown, and the total leaves it out.
 */
export function withObservations<T extends { readonly areaNumber: number }>(
  areas: readonly T[],
  submission: AnalysisSubmission | undefined,
): Array<
  T & { keyObservations: string[]; answered: boolean; notRelevant: boolean }
> {
  return areas.map((area) => {
    const sectionKey = sectionKeyFor(area.areaNumber) ?? "";
    const notRelevant = notRelevantIn(submission, sectionKey);
    return {
      ...area,
      keyObservations: observationsFor(submission, sectionKey),
      answered: !notRelevant && answeredIn(submission, sectionKey),
      notRelevant,
    };
  });
}
