/**
 * AI Risk Assessment form definition with AI configuration
 * and colocated translation loading.
 */

import type { Form } from "../types";
import { aiRiskAssessmentSchema } from "./schema";

export const aiRiskAssessmentForm: Form<typeof aiRiskAssessmentSchema> = {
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
    temperature: 0.1, // Low temperature recommended for reliable tool calling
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
