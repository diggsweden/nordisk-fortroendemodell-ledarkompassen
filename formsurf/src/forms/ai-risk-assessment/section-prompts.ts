/**
 * Section-specific prompt builders for the AI Risk Assessment analysis.
 */
import { getLanguageName } from "@/i18n/routing";
import {
  buildPlainLanguagePrompt,
  type WritingPolicy,
} from "@/lib/ai/plain-language";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";

/** The report recommends actions and lays out a roadmap: instructions allowed. */
export const AI_RISK_WRITING_POLICY: WritingPolicy = {
  instructions: "allowed",
};

/**
 * Language directive appended to every generation prompt, with the
 * plain-language block for locales that have one. Exported so the
 * pipeline's inline prompts (area planning, per-area compliance, roadmap,
 * executive summary in analyze.ts) carry it too — without it those sections
 * come back in English regardless of the form locale.
 */
export const languageInstruction = (locale: string) => {
  const plainLanguage = buildPlainLanguagePrompt({
    locale,
    channel: "report",
    policy: AI_RISK_WRITING_POLICY,
  });
  return `\n\nCRITICAL: Write ALL text in ${getLanguageName(locale)}. Every field, heading, and recommendation must be in ${getLanguageName(locale)}.${plainLanguage ? `\n\n${plainLanguage}` : ""}`;
};

/**
 * Formatting directive. Exported for the same reason `languageInstruction`
 * is: the pipeline's inline prompts in analyze.ts need it too. Without it the
 * per-area compliance fan-out came back with markdown emphasis in its
 * findings, which both report renderers print verbatim.
 *
 * Naming the syntax matters — the bare phrase "Plain text only." was what the
 * fan-out had, and it was obeyed for six of seven areas.
 */
export const FORMAT_INSTRUCTION = `

## Output Formatting
All text content must be plain text only. Do NOT use markdown formatting such as:
- Bold (**text**), italic (*text*), or other emphasis markers
- Headings (#, ##, etc.)
- Bullet points or numbered lists within string fields (use the structured array fields instead)
The report structure is defined by the schema — the UI handles all visual formatting.`;

const BASE_CONTEXT = (input: AnalysisInput, brief: string) =>
  `## Form Submission Data\n\n${input.prompt}\n\n## Research Findings\n\n${brief}`;

export function riskAssessmentPrompt(
  input: AnalysisInput,
  brief: string,
): string {
  return `You are an AI compliance expert. Generate a risk assessment for this AI system.

${BASE_CONTEXT(input, brief)}

Identify specific risks with likelihood, impact, and mitigation strategies. Include a risk matrix summary count. Reference regulatory requirements from the research.${languageInstruction(input.locale)}${FORMAT_INSTRUCTION}`;
}

export function regulatoryAlignmentPrompt(
  input: AnalysisInput,
  brief: string,
): string {
  return `You are an AI compliance expert. Assess regulatory alignment for this AI system.

${BASE_CONTEXT(input, brief)}

Classify under EU AI Act risk categories, assess GDPR compliance with specific issues, and identify relevant national regulations. Reference specific articles and requirements from the research.${languageInstruction(input.locale)}${FORMAT_INSTRUCTION}`;
}

export function additionalConsiderationsPrompt(
  input: AnalysisInput,
  brief: string,
): string {
  return `You are an AI compliance expert. Generate additional considerations for this AI system.

${BASE_CONTEXT(input, brief)}

Provide recommendations for stakeholder engagement, ongoing monitoring, training, and documentation improvements.${languageInstruction(input.locale)}${FORMAT_INSTRUCTION}`;
}
