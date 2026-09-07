/**
 * Formats a validated form submission for the analysis prompt.
 *
 * Shows the model what the respondent actually saw: the question text, the
 * exact option label chosen (with its position on a scale), which questions
 * were left blank, and which section each question belongs to. Every answer
 * also carries a state tag — [yes], [no], [low], [neutral], [high], [skipped],
 * [not answered] — and the legend fixes how each state may be described, so
 * a neutral rating cannot become "there is no …" and a "no" cannot become
 * "the answers do not show". Pure function over resolved field configs — no
 * `server-only` import, so it is unit-tested directly and reusable by the
 * evals.
 */
import type { FormSectionDef } from "@/forms/types";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";

// =============================================================================
// Types
// =============================================================================

/**
 * What an answer says, independent of language. `choice` is a selected option
 * that is neither a scale step nor yes/no (lettered maturity options, checkbox
 * groups); `text` is free text.
 */
export type AnswerState =
  | "not-answered"
  | "skipped"
  | "low"
  | "neutral"
  | "high"
  | "yes"
  | "no"
  | "choice"
  | "text";

export type SubmissionSection = {
  /** The form section key, or null for the unnamed block of a form without sections. */
  readonly sectionKey: string | null;
  /** Resolved section title, or null for the unnamed block. */
  readonly title: string | null;
  /** The formatted block, heading included. */
  readonly text: string;
  /** Every field of the section with the state of its answer, in schema order. */
  readonly answers: ReadonlyArray<SubmissionAnswer>;
};

export type SubmissionAnswer = {
  readonly id: string;
  /** The question text as the respondent saw it. */
  readonly label: string;
  readonly state: AnswerState;
  /**
   * The evidence sentence for an option question, in the report language and
   * without the "Say it as" prefix: what the respondents chose, quoted with
   * the question — or that they left it blank. Null for free text, and for
   * submissions formatted without a locale.
   */
  readonly evidence: string | null;
};

export type AnalysisSubmission = {
  /** Explains the answer notation and the phrasing each state allows. */
  readonly legend: string;
  /** One block per section with at least one field, in form order. */
  readonly sections: readonly SubmissionSection[];
  /** The whole submission as one prompt string: heading, legend, sections. */
  readonly prompt: string;
};

// =============================================================================
// Formatting
// =============================================================================

export const SUBMISSION_LEGEND = `Each question is listed with its id in brackets, the question text as the respondent saw it, the exact option label they chose, and a state tag. The tags fix how each answer may be described:
- [not answered]: the question was left blank. Say that the answers do not show it. Never treat it as the absence or the presence of anything.
- [skipped]: the respondents chose "don't know" or "not relevant". Treat it as not answered; you may say that they answered don't know.
- [no] and [low]: the respondents said no, or disagreed. Report it as their answer ("Ni har svarat att … inte …"), never as "the answers do not show".
- [neutral]: the respondents neither agreed nor disagreed. Say exactly that. Never infer the presence or the absence of anything from it.
- [yes] and [high]: the respondents said yes, or agreed. Report it as their answer ("Ni har svarat att …"), never as an established fact about the organisation.
Report each answer to the question as asked; never split, generalise or extend a compound statement into a claim about something the question did not ask. Never infer practice from a blank or skipped question.`;

const NOT_ANSWERED = "(not answered)";

// =============================================================================
// Ready-made evidence sentences
// =============================================================================

/**
 * One sentence per answered option question, in the report language, that
 * quotes the option label and the question verbatim: the only honest way to
 * report an answer, handed to the model so it paraphrases from it instead of
 * guessing. Locales without templates get the English sentence with a note to
 * translate it.
 */
type EvidenceTemplates = {
  readonly prefix: string;
  readonly statement: (label: string, question: string) => string;
  readonly question: (label: string, question: string) => string;
  /** A blank question ("Har ni …?"). */
  readonly blank: (question: string) => string;
  /** A blank statement ("Vi har …"), where "did not answer the question" misnames it. */
  readonly blankStatement: (statement: string) => string;
};

const EVIDENCE_TEMPLATES: Readonly<Record<string, EvidenceTemplates>> = {
  sv: {
    prefix: "Say it as: ",
    statement: (label, q) => `Ni har svarat ”${label}” på påståendet ”${q}”`,
    question: (label, q) => `Ni har svarat ”${label}” på frågan ”${q}”`,
    blank: (q) => `Ni har inte besvarat frågan ”${q}”`,
    blankStatement: (q) => `Ni har inte tagit ställning till påståendet ”${q}”`,
  },
  en: {
    prefix: "Say it as: ",
    statement: (label, q) => `You answered “${label}” to the statement “${q}”`,
    question: (label, q) => `You answered “${label}” to the question “${q}”`,
    blank: (q) => `You did not answer the question “${q}”`,
    blankStatement: (q) =>
      `You did not take a position on the statement “${q}”`,
  },
  no: {
    prefix: "Say it as: ",
    statement: (label, q) => `Dere har svart «${label}» på utsagnet «${q}»`,
    question: (label, q) => `Dere har svart «${label}» på spørsmålet «${q}»`,
    blank: (q) => `Dere har ikke besvart spørsmålet «${q}»`,
    blankStatement: (q) => `Dere har ikke tatt stilling til utsagnet «${q}»`,
  },
  da: {
    prefix: "Say it as: ",
    statement: (label, q) => `I har svaret ”${label}” på udsagnet ”${q}”`,
    question: (label, q) => `I har svaret ”${label}” på spørgsmålet ”${q}”`,
    blank: (q) => `I har ikke besvaret spørgsmålet ”${q}”`,
    blankStatement: (q) => `I har ikke taget stilling til udsagnet ”${q}”`,
  },
};

function evidenceTemplates(locale: string): EvidenceTemplates {
  const own = EVIDENCE_TEMPLATES[locale];
  if (own) return own;
  return {
    ...EVIDENCE_TEMPLATES.en,
    prefix: "Say it as (translate into the report language): ",
  };
}

/** Option values that mean "no information", across forms. */
const SKIP_VALUES = new Set(["dont-know", "not-relevant", "not-applicable"]);

const STATE_TAGS: Partial<Record<AnswerState, string>> = {
  "not-answered": "[not answered]",
  skipped: "[skipped]",
  low: "[low]",
  neutral: "[neutral]",
  high: "[high]",
  yes: "[yes]",
  no: "[no]",
};

type OptionField = Extract<
  ResolvedFieldConfig,
  { options: ReadonlyArray<{ value: string; label: string }> }
>;

function hasOptions(config: ResolvedFieldConfig): config is OptionField {
  return "options" in config;
}

const isDigit = (value: string) => /^\d+$/.test(value);
const isLetter = (value: string) => /^[a-z]$/i.test(value);

const scaleSteps = (config: OptionField) =>
  config.options.filter((o) => isDigit(o.value)).length;

/** " (4 of 5 on the scale)" for digit-keyed options, " (option C of 5)" for lettered ones. */
function scalePosition(config: OptionField, value: string): string {
  if (isDigit(value)) {
    const steps = scaleSteps(config);
    return steps >= 2 ? ` (${value} of ${String(steps)} on the scale)` : "";
  }
  if (isLetter(value)) {
    const steps = config.options.filter((o) => isLetter(o.value)).length;
    return steps >= 2
      ? ` (option ${value.toUpperCase()} of ${String(steps)})`
      : "";
  }
  return "";
}

function optionLabel(config: OptionField, value: string): string {
  return config.options.find((o) => o.value === value)?.label ?? value;
}

const isBlank = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

export function answerState(
  config: ResolvedFieldConfig,
  value: unknown,
): AnswerState {
  if (isBlank(value)) return "not-answered";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return "choice";
  if (typeof value !== "string" || !hasOptions(config)) return "text";

  if (SKIP_VALUES.has(value)) return "skipped";
  if (value === "yes") return "yes";
  if (value === "no") return "no";
  if (isDigit(value)) {
    const steps = scaleSteps(config);
    if (steps < 2) return "choice";
    const middle = (steps + 1) / 2;
    const position = Number(value);
    if (position === middle) return "neutral";
    return position < middle ? "low" : "high";
  }
  return "choice";
}

function formatAnswer(config: ResolvedFieldConfig, value: unknown): string {
  const state = answerState(config, value);
  const tag = STATE_TAGS[state];

  let shown: string;
  if (isBlank(value)) {
    shown = NOT_ANSWERED;
  } else if (Array.isArray(value)) {
    shown = value
      .map((item) =>
        hasOptions(config) ? optionLabel(config, String(item)) : String(item),
      )
      .join(", ");
  } else if (typeof value === "boolean") {
    shown = value ? "Yes" : "No";
  } else if (typeof value === "string" && hasOptions(config)) {
    shown = `${optionLabel(config, value)}${scalePosition(config, value)}`;
  } else {
    shown = String(value).trim();
  }

  return tag ? `${shown} ${tag}` : shown;
}

/** The chosen option label(s) as the respondent saw them, for the evidence sentence. */
function chosenLabel(config: OptionField, value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item) => optionLabel(config, String(item))).join(", ");
  }
  return optionLabel(config, String(value));
}

/** The evidence sentence itself, or null for free text. */
function evidenceSentence(
  config: ResolvedFieldConfig,
  value: unknown,
  locale: string,
): string | null {
  if (!hasOptions(config)) return null;
  const t = evidenceTemplates(locale);
  const question = config.label.trim();
  const isQuestion = question.endsWith("?");
  if (isBlank(value)) {
    return isQuestion ? t.blank(question) : t.blankStatement(question);
  }
  const label = chosenLabel(config, value);
  return isQuestion
    ? t.question(label, question)
    : t.statement(label, question);
}

function formatField(
  config: ResolvedFieldConfig,
  data: Record<string, unknown>,
  locale: string | undefined,
): string {
  const lines = [`- [${config.id}] ${config.label}`];
  if (config.description) {
    lines.push(`  Help text: ${config.description}`);
  }
  lines.push(`  Answer: ${formatAnswer(config, data[config.id])}`);
  if (locale) {
    const evidence = evidenceSentence(config, data[config.id], locale);
    if (evidence)
      lines.push(`  ${evidenceTemplates(locale).prefix}${evidence}`);
  }
  return lines.join("\n");
}

function answersOf(
  fields: readonly ResolvedFieldConfig[],
  data: Record<string, unknown>,
  locale: string | undefined,
): SubmissionSection["answers"] {
  return fields.map((f) => ({
    id: f.id,
    label: f.label.trim(),
    state: answerState(f, data[f.id]),
    evidence: locale ? evidenceSentence(f, data[f.id], locale) : null,
  }));
}

// =============================================================================
// Public API
// =============================================================================

export function formatSubmission({
  fieldConfigs,
  data,
  sections,
  locale,
}: {
  /** Resolved field configs in schema order (labels already translated). */
  readonly fieldConfigs: readonly ResolvedFieldConfig[];
  /** Validated submission data, keyed by field id. */
  readonly data: Record<string, unknown>;
  /** The form's ordered section definitions; omit for single-page forms. */
  readonly sections?: readonly FormSectionDef[];
  /**
   * Report language. When given, every option question carries a ready-made
   * evidence sentence in that language; omit to leave them out.
   */
  readonly locale?: string;
}): AnalysisSubmission {
  const blocks: SubmissionSection[] = [];

  if (sections && sections.length > 0) {
    const bySection = new Map<string, ResolvedFieldConfig[]>();
    const leftovers: ResolvedFieldConfig[] = [];
    for (const config of fieldConfigs) {
      if (
        config.sectionKey &&
        sections.some((s) => s.key === config.sectionKey)
      ) {
        const list = bySection.get(config.sectionKey) ?? [];
        list.push(config);
        bySection.set(config.sectionKey, list);
      } else {
        leftovers.push(config);
      }
    }

    let numberedSoFar = 0;
    for (const section of sections) {
      const numbered = section.numbered !== false;
      if (numbered) numberedSoFar++;
      const fields = bySection.get(section.key);
      if (!fields || fields.length === 0) continue;

      const title = fields[0].section ?? section.key;
      const heading = numbered
        ? `### ${String(numberedSoFar)}. ${title}`
        : `### ${title}`;
      blocks.push({
        sectionKey: section.key,
        title,
        text: [
          heading,
          ...fields.map((f) => formatField(f, data, locale)),
        ].join("\n"),
        answers: answersOf(fields, data, locale),
      });
    }

    if (leftovers.length > 0) {
      blocks.push({
        sectionKey: null,
        title: null,
        text: leftovers.map((f) => formatField(f, data, locale)).join("\n"),
        answers: answersOf(leftovers, data, locale),
      });
    }
  } else {
    blocks.push({
      sectionKey: null,
      title: null,
      text: fieldConfigs.map((f) => formatField(f, data, locale)).join("\n"),
      answers: answersOf(fieldConfigs, data, locale),
    });
  }

  const prompt = [
    "## Form Submission Data",
    SUBMISSION_LEGEND,
    ...blocks.map((b) => b.text),
  ].join("\n\n");

  return { legend: SUBMISSION_LEGEND, sections: blocks, prompt };
}
