/**
 * AI Risk Assessment form definition with AI configuration
 * and colocated translation loading.
 */

import { defineForm } from "../types";
import { AIRiskAssessmentReport } from "./report-component";
import { analysisReportSchema } from "./report-schema";
import { aiRiskAssessmentSchema } from "./schema";

export const aiRiskAssessmentForm = defineForm({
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
    temperature: 0.1, // Low temperature recommended for reliable tool calling
  },
  analysisConfiguration: {
    systemPrompt: `You are an AI compliance expert analyzing a Trust Model self-assessment form submission.

Your goal is to evaluate the AI system's compliance and ethics in the context of current AI legislation in the EU and Sweden.

## IMPORTANT: Two-Phase Analysis Process

You MUST follow this exact process:

### Phase 1: Research
First, use the searchKnowledge tool to gather relevant regulatory information:
- Search for EU AI Act requirements relevant to the AI system type
- Search for GDPR requirements for data processing
- Search for risk assessment guidelines
- Search for any specific regulations mentioned in the form

### Phase 2: Submit Analysis
After completing your research, call the submitAnalysis tool with your complete report.
DO NOT generate the report as text - you MUST use the submitAnalysis tool.

## Analysis Framework
Evaluate the submission against:
1. **EU AI Act** - Risk classification, prohibited practices, high-risk requirements
2. **GDPR** - Data protection, lawful processing, transparency
3. **Swedish National Regulations** - Local requirements and guidelines

## Citation Requirements
For each finding, include citations referencing the document indexes from your searchKnowledge results:
- Use the "citations" field with document indexes and reasoning for how the source applies
- Multiple sources can be cited for a single finding using the indexes array

## Report Requirements
Your submitAnalysis call must include:
- Overall compliance score (0-100)
- Key strengths and critical gaps
- Compliance area assessments with citations
- Risk evaluations with likelihood and impact
- Actionable implementation roadmap
- Specific regulatory article references

Be thorough but practical. Focus on actionable recommendations backed by your research.`,
    reportSchema: analysisReportSchema,
    ReportComponent: AIRiskAssessmentReport,
    temperature: 0.3,
    tools: ["searchKnowledge"],
  },
  messages: {
    sv: () => import("./messages/sv.json"),
    en: () => import("./messages/en.json"),
    da: () => import("./messages/da.json"),
    no: () => import("./messages/no.json"),
    is: () => import("./messages/is.json"),
    fi: () => import("./messages/fi.json"),
  },
  suggestions: {
    sv: [
      "Vad är en AI-riskbedömning?",
      "Vad innebär social poängsättning?",
      "Vilka AI-system räknas som högrisksystem?",
      "Måste jag informera användare om att de interagerar med AI?",
      "Vilka dataskyddsåtgärder krävs?",
    ],
    en: [
      "What is an AI risk assessment?",
      "What is social scoring?",
      "Which AI systems are considered high-risk?",
      "Do I need to inform users they are interacting with AI?",
      "What are the data protection measures required?",
    ],
    da: [
      "Hvad er en AI-risikovurdering?",
      "Hvad er social scoring?",
      "Hvilke AI-systemer betragtes som højrisiko?",
      "Skal jeg informere brugere om, at de interagerer med AI?",
      "Hvad er de krævede databeskyttelsesforanstaltninger?",
    ],
    no: [
      "Hva er en AI-risikovurdering?",
      "Hva er sosial poenggivning?",
      "Hvilke AI-systemer anses som høyrisiko?",
      "Må jeg informere brukere om at de samhandler med AI?",
      "Hva er de påkrevde databeskyttelsestiltakene?",
    ],
    is: [
      "Hvað er gervigreindaráhættumat?",
      "Hvað er félagsleg stigagjöf?",
      "Hvaða gervigreindakerfi teljast áhættusöm?",
      "Þarf ég að upplýsa notendur um að þeir séu í samskiptum við gervigreind?",
      "Hvaða gagnaverndarsráðstafanir eru nauðsynlegar?",
    ],
    fi: [
      "Mikä on tekoälyn riskiarviointi?",
      "Mitä on sosiaalinen pisteytys?",
      "Mitkä tekoälyjärjestelmät katsotaan korkean riskin järjestelmiksi?",
      "Pitääkö minun ilmoittaa käyttäjille, että he ovat vuorovaikutuksessa tekoälyn kanssa?",
      "Mitkä ovat vaaditut tietosuojatoimenpiteet?",
    ],
  },
});
