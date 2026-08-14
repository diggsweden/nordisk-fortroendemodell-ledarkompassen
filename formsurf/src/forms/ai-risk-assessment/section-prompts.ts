/**
 * Section-specific prompt builders for the AI Risk Assessment analysis.
 */
import { getLanguageName } from "@/i18n/routing";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";

/**
 * Language directive appended to every generation prompt. Exported so the
 * pipeline's inline prompts (area planning, per-area compliance, roadmap,
 * executive summary in analyze.ts) carry it too — without it those sections
 * come back in English regardless of the form locale.
 */
export const languageInstruction = (locale: string) =>
  `\n\nCRITICAL: Write ALL text in ${getLanguageName(locale)}. Every field, heading, and recommendation must be in ${getLanguageName(locale)}.`;

const FORMAT_INSTRUCTION = `\n\nAll text must be plain text only. No markdown formatting (bold, italic, headings, bullets). The schema structure handles formatting.`;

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

export function metadataPrompt(input: AnalysisInput): string {
  return `Extract metadata from this form submission. Return the AI system name, organization name, and set analysis version to "2.0".

${input.prompt}${languageInstruction(input.locale)}${FORMAT_INSTRUCTION}`;
}
