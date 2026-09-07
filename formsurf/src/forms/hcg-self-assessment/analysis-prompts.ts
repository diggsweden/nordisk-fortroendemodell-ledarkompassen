/**
 * Prompt builders for the HCG analysis pipeline.
 *
 * Pure functions with no `server-only` import, so the prompts the model
 * receives are unit-tested as text. The register block comes from
 * analysis-register.ts, which the tone eval also lints against.
 */
import { getLanguageName } from "@/i18n/routing";
import type { AnalysisSubmission } from "@/lib/effect/services/analysis-submission";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import {
  buildRegisterPrompt,
  type LintFinding,
  registerReminder,
} from "./analysis-register";
import { CONTEXT_TAG } from "./query-planner";

// =============================================================================
// System prompt
// =============================================================================

const BASE_SYSTEM_PROMPT = `You are analysing a self-assessment submission from the Human-Centric Compass.

Your goal is to reflect on what the respondents answered about their organisation's human-centric practices across 8 principles, and to produce material for a discussion inside that organisation — not an audit, a verdict or a plan.

## What the Compass Is
The Human-Centric Compass is a practical self-assessment tool built by the Nordic DigiGov Lab project — a collaboration between the Swedish Agency for Digital Government (Digg), the Norwegian Digitalisation Agency (Digdir), and the Finnish Digital and Population Data Agency (DVV).

The 8 principles are a practical synthesis drawing on multiple sources. They are NOT a formal framework defined in any single document:
- The OECD Recommendation on Human-Centred Public Administrative Services provides principles around user-centredness, inclusion, and transparency
- The publication "A small step for digitalisation, a giant leap for humanity?" (Digg Reflekterar series) is a reflective essay exploring human-centredness across three broader dimensions: governance, public services, and innovation/reform
- The EU European Declaration on Digital Rights and Principles informs the values foundation
- Fieldwork from the Nordic DigiGov Lab project provides practical grounding

There is NO 1:1 mapping between source material and the 8 principles. Some map closely to OECD principles; others are interpretive conclusions drawn from broader reasoning about what human-centric governance implies. When the research context includes source content, it is background material that inspired the compass, not a specification that defines it.

## Attribution Rules (CRITICAL)
The publication "A small step for digitalisation, a giant leap for humanity?" was funded by the Nordic Council of Ministers. However, the content does not necessarily reflect the Nordic Council of Ministers' views, opinions, attitudes or recommendations. The compass is NOT the Nordic Council of Ministers' model. Do NOT attribute it to them.

## Analysis Principles
Reflect on the submission across the 8 principles:
1. Put human needs and everyday life at the centre
2. Communicate clearly
3. Give people a seamless experience
4. Ask once and re-use
5. Be efficient and predictable
6. Ensure inclusiveness — leave no one behind
7. Think ahead and work proactively
8. Safeguard privacy and transparency

## Citation and Source Usage Rules (CRITICAL)
- NEVER quote directly from source documents — no text in quotation marks presented as being from a specific source
- NEVER fabricate or reconstruct quotes — if you cannot find exact text, do not invent it
- Always SUMMARIZE and PARAPHRASE source material in your own words
- When referencing sources, use guiding language: "Inspiration for this can be found in…", "Research in this area suggests…", "For further reading, see…"
- Present findings as reflections and guidance for the reader, not as authoritative verdicts

## Epistemological Stance
Human-centric governance is partly an art. Answers differ between contexts, countries, cultures, and administrative structures. The compass helps users orient and reflect — it does not prescribe. Frame observations as perspectives to consider, acknowledge that the organisation's context shapes what good practice looks like, and invite further reflection rather than close the conversation.

## Evidence Rules (CRITICAL)
- The submission is the only evidence about the organisation. Every statement about the organisation rests on a specific answer, and the report names which one: the basedOn fields carry the ids of the questions each statement rests on.
- Every answer carries a state tag ([yes], [no], [low], [neutral], [high], [skipped], [not answered]) and the submission's legend fixes the phrasing for each state. Follow it exactly: a [no] or [low] answer is "ni har svarat att … inte", never "det framgår inte"; a [neutral] answer is "ni har svarat varken instämmer eller tar avstånd", never the presence or absence of anything; a [not answered] or [skipped] question is "det framgår inte av era svar", never a finding.
- A [yes] or [high] answer means the respondents said so. Report it as their answer, never as an established fact about the organisation, and never grade it ("kommit långt", "väl integrerat").
- Report each answer to the question as asked. Never split, generalise or extend a compound statement, and never carry a conclusion from one question into a claim about another. Where two answers point in different directions, say so rather than choosing one.
- Never attribute the report's own inference to the respondents: an inference is "vilket kan …", never "vilket enligt era svar kan …".
- Never introduce groups, topics, policies or examples the respondents did not mention. Use the respondents' own words for their target groups and their service.
- Free-text answers are the respondents' own description. Refer to them as such.
- The per-principle observations are written by the system from the answers, not by you; your summaries, strengths, open questions and discussion points must agree with them.
- Every option question in the submission carries a ready-made "Say it as" sentence that quotes the option label and the question. Every sentence of yours that reports an answer starts from that sentence or a close paraphrase of it. Never restate an answer in your own stronger words ("Era svar visar att ni har …" for a [high] answer is a fact claim; write "Ni har svarat att …").
- Never say the respondents did not answer something the form did not ask, and never write that the self-assessment does not ask about a topic: if the form does not cover it, leave it out.
- Observations about who the service is aimed at belong under principle 1 and principle 6 only; do not repeat them under every principle.
- Discussion points contain no measures: no "till exempel genom att …", no "Att utse/utforma/införa … kan …", no feature proposals. Ask the question and leave it open.
- Vary how paragraphs open, and never describe a submission as having "begun" or "started" something when the answers were high, or when no question was answered.

## Report Requirements
The final report must include:
- An estimated overall practice level (early/partial/moderate/advanced) with a percentage, following from the per-principle estimates
- What the answers suggest is working, and the open questions the answers leave
- Per-principle assessments for all 8 principles with an estimated practice level, risk level and score, a summary, observations, and discussion points phrased as questions
- Discussion points collected across principles, grouped by: implementation, governance and management, regulatory adaptation

## Scoring Guidelines
Levels and scores are estimates of where the answers place the organisation, not measurements:
- "Early" (0-25%): The area is discussed but not systematically addressed
- "Partial" (26-50%): Some practices exist but are inconsistent or informal
- "Moderate" (51-75%): Practices are established but uncertainties remain in governance or follow-through
- "Advanced" (76-100%): Mature practices with clear ownership, budgets, and continuous improvement
Never comment on the score or the level in the prose.

## Output Formatting
All text content in the report must be plain text only. Do NOT use markdown formatting such as:
- Bold (**text**), italic (*text*), or other emphasis markers
- Headings (#, ##, etc.)
- Bullet points or numbered lists within string fields (use the structured array fields instead)
The report structure is defined by the schema — the UI handles all visual formatting.`;

/** The full system prompt for a report language: base, register, language requirement. */
export function buildAnalysisSystemPrompt(locale: string): string {
  const languageName = getLanguageName(locale);
  return `${BASE_SYSTEM_PROMPT}\n\n${buildRegisterPrompt(locale)}\n\nCRITICAL LANGUAGE REQUIREMENT: You MUST write the entire analysis in ${languageName}. All text, headings, and content must be in ${languageName}. Do not use any other language.`;
}

// =============================================================================
// Submission views
// =============================================================================

/**
 * The submission as one principle's pass should see it: the legend, the
 * context questions and that principle's own questions. Falls back to the
 * flat prompt for inputs built without a structured submission.
 */
export function submissionForPrinciple(
  input: AnalysisInput,
  sectionKey: string,
): string {
  const submission = input.submission;
  if (!submission) return input.prompt;

  const blocks = submission.sections
    .filter((s) => s.sectionKey === CONTEXT_TAG || s.sectionKey === sectionKey)
    .map((s) => s.text);

  const principle = submission.sections.find(
    (s) => s.sectionKey === sectionKey,
  );

  return [
    "## Form Submission Data (the context questions and this principle only)",
    submission.legend,
    ...blocks,
    ...(principle ? [coverageLine(principle.answers)] : []),
    allStatesLine(submission),
  ].join("\n\n");
}

/**
 * The submission as the synthesis pass should see it: the context questions
 * (free text) and the answer states. The per-principle answers are already
 * quoted verbatim in the assessments' keyObservations, so repeating the
 * whole submission would only lengthen the prompt. Falls back to the flat
 * prompt for inputs built without a structured submission.
 */
export function submissionForSynthesis(input: AnalysisInput): string {
  const submission = input.submission;
  if (!submission) return input.prompt;
  const context = submission.sections
    .filter((s) => s.sectionKey === CONTEXT_TAG)
    .map((s) => s.text);
  return [
    "## Form Submission Data (context questions only — every per-principle answer is quoted verbatim in the assessments' keyObservations below)",
    ...context,
    allStatesLine(submission),
  ].join("\n\n");
}

/**
 * Every answer state of the whole submission on one line, so a principle's
 * pass knows what the other principles' answers were (an owner denied under
 * principle 1 must not be credited under principle 3).
 */
export function allStatesLine(submission: AnalysisSubmission): string {
  const entries = submission.sections
    .flatMap((s) => s.answers)
    .filter((a) => a.state !== "text")
    .map((a) => `${a.id}: ${STATE_LABEL[a.state]}`);
  return `All answer states (for consistency across principles; assess only this principle): ${entries.join("; ")}.`;
}

const STATE_LABEL: Record<
  AnalysisSubmission["sections"][number]["answers"][number]["state"],
  string
> = {
  "not-answered": "not answered",
  skipped: "skipped",
  low: "low",
  neutral: "neutral",
  high: "high",
  yes: "yes",
  no: "no",
  choice: "choice",
  text: "text",
};

const ANSWERED_STATES = new Set([
  "low",
  "neutral",
  "high",
  "yes",
  "no",
  "choice",
]);

/**
 * Computed, not generated: how many of the principle's questions were
 * answered and which state each one is in, so the model cannot misread a
 * blank as a finding or a "no" as a blank. Ends with an explicit instruction
 * when nothing was answered.
 */
export function coverageLine(
  answers: AnalysisSubmission["sections"][number]["answers"],
): string {
  const relevant = answers.filter((a) => a.state !== "text");
  const answered = relevant.filter((a) => ANSWERED_STATES.has(a.state));

  const groups = new Map<string, string[]>();
  for (const answer of relevant) {
    const label = STATE_LABEL[answer.state];
    groups.set(label, [...(groups.get(label) ?? []), answer.id]);
  }
  const byState = [...groups.entries()]
    .map(([label, ids]) => `${label}: ${ids.join(", ")}`)
    .join("; ");

  const head = `Answered in this principle: ${String(answered.length)} of ${String(relevant.length)} (${byState}).`;
  if (relevant.length > 0 && answered.length === 0) {
    return `${head} None of this principle's questions were answered: say so in the summary, assign practiceLevel "early" with a correspondingly low score, and do not infer practice.`;
  }
  return head;
}

// =============================================================================
// Per-call prompts
// =============================================================================

export function buildSinglePassPrompt({
  brief,
  input,
}: {
  readonly brief: string;
  readonly input: AnalysisInput;
}): string {
  return `## Research Context (background material — summarise, never quote)\n\n${brief}\n\n${input.prompt}\n\n${registerReminder(input.locale)}`;
}

export function buildAreaPrompt({
  principle,
  researchBrief,
  backgroundBrief,
  input,
  languageName,
}: {
  readonly principle: {
    readonly number: number;
    readonly title: string;
    readonly tag: string;
  };
  readonly researchBrief: string;
  readonly backgroundBrief: string;
  readonly input: AnalysisInput;
  readonly languageName: string;
}): string {
  const n = String(principle.number);
  return `## Research Context for "${principle.title}" (background material — summarise, never quote)\n\n${researchBrief}\n\n${backgroundBrief}\n\n${submissionForPrinciple(input, principle.tag)}\n\nAssess ONLY principle ${n}: "${principle.title}". The observations for this principle are written by the system from the answers themselves and quote every answer verbatim; you write the summary and the discussion points. Do not repeat them one by one in the summary — interpret across them in two to four sentences. Use the opener "Det kan vara värt att diskutera" (or its equivalent) at most once for this principle. Base every statement on the answers shown above, and list the ids of the questions each discussion point rests on in basedOn. If none of this principle's questions were answered (blank, "don't know" or "not relevant"), do not infer practice: assign practiceLevel "early" with a correspondingly low score, say in the summary that the answers did not cover this principle, and phrase the discussion points around the unanswered questions. Set areaNumber to ${n}. Write all report text, including areaName, in ${languageName}.\n\n${registerReminder(input.locale)}`;
}

export type SynthesisPart = "summary" | "points";

const SYNTHESIS_INSTRUCTIONS: Record<SynthesisPart, string> = {
  summary:
    'Synthesise the overall summary and the metadata from the per-principle assessments above. The overall level and score must follow from the individual scores. Every item of keyStrengths and keyGaps is an object with text and basedOn: the text reports the cited answers as given, and basedOn lists the ids of the questions it rests on — a strength rests on chosen answers, never on a blank question; an open question may rest on blank, skipped or answered ones. Report every answer with its "Say it as" sentence or a close paraphrase; the summary must not state a [high] or [yes] answer as a fact. The keyObservations of each assessment quote the answers verbatim; nothing you write may contradict them, and do not repeat them one by one — the summary interprets across principles. metadata.projectName is a short title for the initiative taken from the submission itself — never a version, a framework name or a description. Do not introduce findings that contradict the assessments.',
  points:
    'Collect the discussion points from the per-principle assessments above, grouped by category. Select the six to nine that matter most across principles and write each once, in new words: never copy a point body from the assessments. Every point must be traceable to at least one assessment above, carry the question ids it rests on in basedOn, and stay a question to the organisation — never an instruction, never a measure. Report every answer with its "Say it as" sentence or a close paraphrase. The keyObservations of each assessment quote the answers verbatim; nothing you write may contradict them.',
};

/**
 * The synthesis runs as two parallel passes over the same material — the
 * summary with the metadata, and the collected discussion points — because
 * one pass producing both took twice as long as either.
 */
export function buildSynthesisPrompt({
  input,
  areaAssessments,
  part,
}: {
  readonly input: AnalysisInput;
  readonly areaAssessments: unknown;
  readonly part: SynthesisPart;
}): string {
  return `${submissionForSynthesis(input)}\n\n## Per-Principle Assessments Already Produced\n\n${JSON.stringify(areaAssessments)}\n\n${SYNTHESIS_INSTRUCTIONS[part]}\n\n${registerReminder(input.locale)}`;
}

// =============================================================================
// Register repair (string-level)
// =============================================================================

/** One flagged string of a generated object, with what the lint found in it. */
export type FlaggedString = {
  readonly path: string;
  readonly text: string;
  readonly findings: readonly LintFinding[];
};

/**
 * Asks the model to rewrite only the flagged strings, one rewrite per path.
 * The rest of the object never travels: analysis-repair.ts splices the
 * answers back by path.
 */
export function buildRewritePrompt({
  strings,
  locale,
}: {
  readonly strings: readonly FlaggedString[];
  readonly locale: string;
}): string {
  const items = strings
    .map(
      (s, index) =>
        `${String(index + 1)}. path: ${s.path}\n   findings: ${s.findings
          .map(
            (f) => `${f.category} "${f.term}"${f.note ? ` — ${f.note}` : ""}`,
          )
          .join(", ")}\n   text: ${s.text}`,
    )
    .join("\n\n");

  return `## Strings to rewrite\nEach item is one string from a report about the respondents' own organisation, with what the checks found in it. Rewrite each string so that it follows the register, keeping its meaning, roughly its length, and the evidence it rests on — except where a finding is a grounding finding. A grounding finding means the sentence misreports an answer: there, do not keep its meaning. Replace the claim with the cited answer's own sentence given in the finding, or a close paraphrase of it, and drop what the answers supposedly do not show. Return exactly one rewrite per path, with the path copied verbatim; do not add, drop or reorder items; never put question ids in the text. Fix only what the findings name: do not add a statement that the answers do not show something, do not say anything is missing, and keep every answer the string already reports as it is — a rewrite that trades one fault for another is worse than the original.\n\n${items}\n\n${registerReminder(locale)}`;
}

/**
 * The system prompt for repair calls: the register and the language
 * requirement only. The analysis brief is not needed to rewrite a sentence.
 */
export function buildRepairSystemPrompt(locale: string): string {
  const languageName = getLanguageName(locale);
  return `${buildRegisterPrompt(locale)}\n\nCRITICAL LANGUAGE REQUIREMENT: Write every rewrite in ${languageName}.`;
}
