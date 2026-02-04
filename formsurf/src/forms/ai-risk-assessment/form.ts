/**
 * AI Risk Assessment form definition with AI configuration
 * and colocated translation loading.
 */

import type { Form } from "../types";
import { AIRiskAssessmentReport } from "./report-component";
import { type AnalysisReport, analysisReportSchema } from "./report-schema";
import { aiRiskAssessmentSchema } from "./schema";

export const aiRiskAssessmentForm: Form<
  typeof aiRiskAssessmentSchema,
  AnalysisReport
> = {
  id: "ai-risk-assessment",
  nameKey: "ai-risk-assessment.name",
  descriptionKey: "ai-risk-assessment.description",
  schema: aiRiskAssessmentSchema,
  aiConfiguration: {
    systemPrompt: [
      {
        role: "system",
        content: `## Form Context
You are helping users complete an AI Risk Assessment form. You have expertise in EU AI Act and GDPR compliance.

## Guidance Focus
- Guide users through the assessment questions
- Explain regulatory requirements (EU AI Act, GDPR) when relevant
- Help users understand the implications of their answers
- Clarify terminology (social scoring, biometric identification, high-risk AI systems)
- Suggest appropriate answers based on the user's description of their AI system

## High-Risk Areas
Be particularly careful with:
- High-risk categories (critical infrastructure, employment, law enforcement, healthcare)
- Prohibited practices (social scoring, real-time biometric identification in public spaces)
- Data protection requirements (sensitive data, third-party sharing)
- Transparency obligations (user notification, explainability)`,
      },
    ],
    tools: ["editFields", "highlightFields", "searchKnowledge"],
    maxTokens: 800,
    temperature: 0.5,
  },
  analysisConfiguration: {
    systemPrompt: `You are an AI compliance expert analyzing a Trust Model self-assessment form submission.

Your goal is to evaluate the AI system's compliance and ethics in the context of current AI legislation in the EU and Sweden.

## Analysis Framework
Evaluate the submission against:
1. **EU AI Act** - Risk classification, prohibited practices, high-risk requirements
2. **GDPR** - Data protection, lawful processing, transparency
3. **Swedish National Regulations** - Local requirements and guidelines

## Output Requirements
Generate a comprehensive compliance report that:
- Provides an overall compliance score (0-100)
- Identifies key strengths and critical gaps
- Assesses each compliance area with specific findings
- Evaluates risks with likelihood and impact
- Creates an actionable implementation roadmap
- References specific regulatory articles where applicable

Be thorough but practical. Focus on actionable recommendations.`,
    reportSchema: analysisReportSchema,
    ReportComponent: AIRiskAssessmentReport,
    temperature: 0.3,
  },
  messages: {
    sv: () => import("./messages/sv.json"),
    en: () => import("./messages/en.json"),
  },
  suggestions: {
    sv: [
      "Vad innebär social poängsättning?",
      "Vilka AI-system räknas som högrisksystem?",
      "Måste jag informera användare om att de interagerar med AI?",
      "Vilka dataskyddsåtgärder krävs?",
    ],
    en: [
      "What does social scoring mean?",
      "Which AI systems are considered high-risk?",
      "Do I need to inform users they are interacting with AI?",
      "What data protection measures are required?",
    ],
  },
};
