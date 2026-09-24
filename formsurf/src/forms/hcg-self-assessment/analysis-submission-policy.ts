/**
 * What this form adds to the shared submission format.
 *
 * Both halves used to sit in `lib/effect/services/analysis-submission.ts` and
 * so reached every form, including Förtroendemodellen, whose pipeline has no
 * observations and writes in languages these templates do not cover. They are
 * this form's, so they live here and are handed to the framework through the
 * form definition's `submissionPolicy`.
 *
 * - `HCG_SUBMISSION_INSTRUCTIONS` is the register the client asked for: name
 *   the answer you rest on, never assert it as a fact about the organisation.
 * - `hcgEvidence` is the sentence `analysis-observations.ts` quotes verbatim,
 *   so every statement of fact about an answer is true by construction.
 */
import type {
  EvidenceInput,
  SubmissionPolicy,
} from "@/lib/effect/services/analysis-submission";

/**
 * Appended to the notation legend for this form only. English, like the rest
 * of the prompts — the answers and the report are in the report language.
 */
export const HCG_SUBMISSION_INSTRUCTIONS = `How to read the tags for this report:
- [not answered]: the answers do not show it; never treat it as the absence or the presence of anything.
- [skipped]: treat it as not answered.
- [neutral]: never infer the presence or the absence of anything from it.
- [yes] and [high]: what the respondents said, never an established fact about the organisation.
- No tag: a named option or the respondents' own words. The label is the whole answer; read no direction or degree into it. An answer that the question is not relevant to the respondents is such an answer: report it as what they said, never as a gap or as unanswered, and infer no practice from it.
Every answer is quoted verbatim in the report's observations by the system, so do not walk through them one by one — interpret across them. Every statement about the organisation still names the answer it rests on ("Ni har svarat att …") or reads across several ("Era svar tyder på att …"); never state one flatly as a fact. Never split, generalise or extend a compound statement into a claim about something the question did not ask, and never infer practice from a blank or skipped question.`;

/**
 * One sentence per option question, in the report language, quoting the option
 * label and the question verbatim — or saying the question was left blank.
 * All six locales this form ships are covered; anything else falls back to
 * English. The fi and is sentences have not been through a native reviewer.
 */
type EvidenceTemplates = {
  readonly statement: (label: string, question: string) => string;
  readonly question: (label: string, question: string) => string;
  /** A blank question ("Har ni …?"). */
  readonly blank: (question: string) => string;
  /** A blank statement ("Vi har …"), where "did not answer the question" misnames it. */
  readonly blankStatement: (statement: string) => string;
};

const EVIDENCE_TEMPLATES: Readonly<Record<string, EvidenceTemplates>> = {
  sv: {
    statement: (label, q) => `Ni har svarat ”${label}” på påståendet ”${q}”`,
    question: (label, q) => `Ni har svarat ”${label}” på frågan ”${q}”`,
    blank: (q) => `Ni har inte besvarat frågan ”${q}”`,
    blankStatement: (q) => `Ni har inte tagit ställning till påståendet ”${q}”`,
  },
  en: {
    statement: (label, q) => `You answered “${label}” to the statement “${q}”`,
    question: (label, q) => `You answered “${label}” to the question “${q}”`,
    blank: (q) => `You did not answer the question “${q}”`,
    blankStatement: (q) =>
      `You did not take a position on the statement “${q}”`,
  },
  no: {
    statement: (label, q) => `Dere har svart «${label}» på utsagnet «${q}»`,
    question: (label, q) => `Dere har svart «${label}» på spørsmålet «${q}»`,
    blank: (q) => `Dere har ikke besvart spørsmålet «${q}»`,
    blankStatement: (q) => `Dere har ikke tatt stilling til utsagnet «${q}»`,
  },
  da: {
    statement: (label, q) => `I har svaret ”${label}” på udsagnet ”${q}”`,
    question: (label, q) => `I har svaret ”${label}” på spørgsmålet ”${q}”`,
    blank: (q) => `I har ikke besvaret spørgsmålet ”${q}”`,
    blankStatement: (q) => `I har ikke taget stilling til udsagnet ”${q}”`,
  },
  fi: {
    statement: (label, q) => `Vastasitte ”${label}” väittämään ”${q}”`,
    question: (label, q) => `Vastasitte ”${label}” kysymykseen ”${q}”`,
    blank: (q) => `Ette vastanneet kysymykseen ”${q}”`,
    blankStatement: (q) => `Ette ottaneet kantaa väittämään ”${q}”`,
  },
  is: {
    statement: (label, q) =>
      `Þið svöruðuð „${label}“ við fullyrðingunni „${q}“`,
    question: (label, q) => `Þið svöruðuð „${label}“ við spurningunni „${q}“`,
    blank: (q) => `Þið svöruðuð ekki spurningunni „${q}“`,
    blankStatement: (q) =>
      `Þið tókuð ekki afstöðu til fullyrðingarinnar „${q}“`,
  },
};

const templatesFor = (locale: string): EvidenceTemplates =>
  EVIDENCE_TEMPLATES[locale] ?? EVIDENCE_TEMPLATES.en;

/** The evidence sentence for one answer, or null for free text. */
export function hcgEvidence(
  answer: EvidenceInput,
  locale: string,
): string | null {
  if (!answer.hasOptions) return null;
  const t = templatesFor(locale);
  const question = answer.label;
  const isQuestion = question.endsWith("?");
  if (answer.chosenLabel === null) {
    return isQuestion ? t.blank(question) : t.blankStatement(question);
  }
  return isQuestion
    ? t.question(answer.chosenLabel, question)
    : t.statement(answer.chosenLabel, question);
}

/**
 * This form's one "no information" option. "Vet inte" says nothing about
 * practice. "Inte relevant" does: the respondents say the question does not
 * apply to them, which is an answer, the same way `not-applicable` is a
 * substantive answer in Förtroendemodellen ("Does not generate decisions").
 * It was in this set until 18.09, so the report wrote "obesvarade" about
 * questions the respondents had answered; now it renders untagged, and the
 * legend's rule for an untagged answer applies — the label is the answer.
 */
const HCG_SKIP_VALUES = ["dont-know"] as const;

/**
 * The option value that says a question does not apply. A principle whose
 * every question is answered this way is not assessed at all — no model
 * call, no level, no score; see `analysis-observations.ts`.
 */
export const HCG_NOT_RELEVANT_VALUE = "not-relevant";

/** Handed to the framework by the form definition. */
export const hcgSubmissionPolicy: SubmissionPolicy = {
  instructions: HCG_SUBMISSION_INSTRUCTIONS,
  evidence: hcgEvidence,
  skipValues: HCG_SKIP_VALUES,
};
