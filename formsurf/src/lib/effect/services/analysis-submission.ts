/**
 * Formats a validated form submission for the analysis prompt.
 *
 * Shows the model what the respondent actually saw: the question text, the
 * exact option label chosen (with its position on a scale), which questions
 * were left blank, and which section each question belongs to. Every answer
 * also carries a state tag — [yes], [no], [low], [neutral], [high], [skipped],
 * [not answered] — and the notation legend says what each one means.
 *
 * This module describes the submission and nothing else. What a report may
 * then say about an answer is the form's business, not the framework's: a
 * form that wants writing rules in the prompt, or a ready-made sentence to
 * quote, supplies them through `SubmissionPolicy` from its own directory. A
 * form that supplies none gets the answers and the notation, which is what a
 * general analysis pipeline needs.
 *
 * Pure function over resolved field configs — no `server-only` import, so it
 * is unit-tested directly and reusable by the evals.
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
   * What the form's policy offers a report to quote for this answer, in the
   * report language. Null when the form declares no policy, when the policy
   * declines this answer, or when the submission was formatted without a
   * locale. The framework never writes one.
   */
  readonly evidence: string | null;
};

/**
 * What a form adds to the submission beyond the answers themselves. Both parts
 * are optional and live in the form's own directory.
 */
export type SubmissionPolicy = {
  /**
   * Appended to the notation legend: the form's instructions to whatever
   * writes its report. The framework neither reads nor validates these.
   */
  readonly instructions?: string;
  /**
   * Builds the sentence a report may quote for one answer, or null to offer
   * none. Called once per field, only when a locale is given.
   */
  readonly evidence?: (answer: EvidenceInput, locale: string) => string | null;
  /**
   * Option values this form uses to mean "no information", tagged [skipped].
   * There is no shared default: the same value means different things in
   * different forms — Förtroendemodellen's `not-applicable` is a substantive
   * answer ("Does not generate decisions"), not a shrug. A form that declares
   * none has every chosen option read as an answer.
   */
  readonly skipValues?: readonly string[];
};

/** What a policy's `evidence` builder is told about one answer. */
export type EvidenceInput = {
  readonly id: string;
  /** The question text as the respondent saw it, trimmed. */
  readonly label: string;
  readonly state: AnswerState;
  readonly hasOptions: boolean;
  /** The chosen option label(s), or null when blank or free text. */
  readonly chosenLabel: string | null;
};

export type AnalysisSubmission = {
  /** The answer notation, plus the form's own instructions when it has any. */
  readonly legend: string;
  /** One block per section with at least one field, in form order. */
  readonly sections: readonly SubmissionSection[];
  /** The whole submission as one prompt string: heading, legend, sections. */
  readonly prompt: string;
};

// =============================================================================
// Formatting
// =============================================================================

/**
 * What the notation means, and nothing about how to write. Every form gets
 * this; a form's own writing rules arrive through `SubmissionPolicy`.
 */
export const NOTATION_LEGEND = `Each question is listed with its id in brackets, the question text as the respondent saw it, the exact option label they chose, and a state tag. The tags say what was answered:
- [not answered]: the question was left blank.
- [skipped]: the respondents chose an option this form counts as no information.
- [no] and [low]: the respondents said no, or chose a point below the middle of the scale.
- [neutral]: the respondents chose the middle of the scale.
- [yes] and [high]: the respondents said yes, or chose a point above the middle of the scale.`;

const NOT_ANSWERED = "(not answered)";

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
  skipValues: ReadonlySet<string> = new Set(),
): AnswerState {
  if (isBlank(value)) return "not-answered";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return "choice";
  if (typeof value !== "string" || !hasOptions(config)) return "text";

  if (skipValues.has(value)) return "skipped";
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

function formatAnswer(
  config: ResolvedFieldConfig,
  value: unknown,
  skipValues: ReadonlySet<string>,
): string {
  const state = answerState(config, value, skipValues);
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

/** What a policy's evidence builder is told about one field. */
function evidenceInput(
  config: ResolvedFieldConfig,
  value: unknown,
  skipValues: ReadonlySet<string>,
): EvidenceInput {
  const options = hasOptions(config);
  return {
    id: config.id,
    label: config.label.trim(),
    state: answerState(config, value, skipValues),
    hasOptions: options,
    chosenLabel: options && !isBlank(value) ? chosenLabel(config, value) : null,
  };
}

function formatField(
  config: ResolvedFieldConfig,
  data: Record<string, unknown>,
  skipValues: ReadonlySet<string>,
): string {
  const lines = [`- [${config.id}] ${config.label}`];
  if (config.description) {
    lines.push(`  Help text: ${config.description}`);
  }
  lines.push(`  Answer: ${formatAnswer(config, data[config.id], skipValues)}`);
  return lines.join("\n");
}

function answersOf(
  fields: readonly ResolvedFieldConfig[],
  data: Record<string, unknown>,
  locale: string | undefined,
  policy: SubmissionPolicy | undefined,
  skipValues: ReadonlySet<string>,
): SubmissionSection["answers"] {
  return fields.map((f) => {
    const input = evidenceInput(f, data[f.id], skipValues);
    return {
      id: input.id,
      label: input.label,
      state: input.state,
      evidence:
        locale && policy?.evidence ? policy.evidence(input, locale) : null,
    };
  });
}

// =============================================================================
// Public API
// =============================================================================

export function formatSubmission({
  fieldConfigs,
  data,
  sections,
  locale,
  policy,
}: {
  /** Resolved field configs in schema order (labels already translated). */
  readonly fieldConfigs: readonly ResolvedFieldConfig[];
  /** Validated submission data, keyed by field id. */
  readonly data: Record<string, unknown>;
  /** The form's ordered section definitions; omit for single-page forms. */
  readonly sections?: readonly FormSectionDef[];
  /**
   * Report language. Only a form policy's evidence builder uses it; omit it
   * and no answer carries an evidence sentence.
   */
  readonly locale?: string;
  /**
   * The form's own instructions and evidence sentences. Omit for the plain
   * rendering: answers, notation, nothing else.
   */
  readonly policy?: SubmissionPolicy;
}): AnalysisSubmission {
  const skipValues = new Set(policy?.skipValues ?? []);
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
          ...fields.map((f) => formatField(f, data, skipValues)),
        ].join("\n"),
        answers: answersOf(fields, data, locale, policy, skipValues),
      });
    }

    if (leftovers.length > 0) {
      blocks.push({
        sectionKey: null,
        title: null,
        text: leftovers.map((f) => formatField(f, data, skipValues)).join("\n"),
        answers: answersOf(leftovers, data, locale, policy, skipValues),
      });
    }
  } else {
    blocks.push({
      sectionKey: null,
      title: null,
      text: fieldConfigs
        .map((f) => formatField(f, data, skipValues))
        .join("\n"),
      answers: answersOf(fieldConfigs, data, locale, policy, skipValues),
    });
  }

  const legend = policy?.instructions
    ? `${NOTATION_LEGEND}\n${policy.instructions}`
    : NOTATION_LEGEND;

  const prompt = [
    "## Form Submission Data",
    legend,
    ...blocks.map((b) => b.text),
  ].join("\n\n");

  return { legend, sections: blocks, prompt };
}
