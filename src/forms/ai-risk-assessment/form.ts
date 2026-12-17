/**
 * AI Risk Assessment form definition with AI configuration
 * and colocated translation loading.
 */

import { defineForm } from "../types";
import { analyze } from "./analyze";
import { analysisReportSchema } from "./report-schema";
import { aiRiskAssessmentSchema } from "./schema";
import { AI_RISK_WRITING_POLICY } from "./section-prompts";

export const aiRiskAssessmentForm = defineForm({
  id: "ai-risk-assessment",
  nameKey: "ai-risk-assessment.name",
  descriptionKey: "ai-risk-assessment.description",
  schema: aiRiskAssessmentSchema,
  landingPages: {
    sv: "https://www.dataportal.se/nordiska-fortroendemodellen-for-ai",
    en: "https://www.dataportal.se/en/nordic-trust-model-for-ai-systems-beta",
  },
  // Multi-page wizard: one page per section, all numbered (no intro step).
  // Page membership derives from each field's `sectionKey` (see schema.ts).
  sections: [
    { key: "sections.general" },
    { key: "sections.legal-ethics" },
    { key: "sections.system-info" },
    { key: "sections.data-security" },
    { key: "sections.model-performance" },
    { key: "sections.transparency-control" },
  ],
  writing: AI_RISK_WRITING_POLICY,
  aiConfiguration: {
    systemPrompt: [
      {
        role: "system",
        content: `## Form Context
You are helping users complete an AI Risk Assessment form. You have expertise in EU AI Act and GDPR compliance.

## The Trust Model
This form is the Nordic Trust Model for AI Systems (Swedish: Förtroendemodellen, Norwegian: Tillitsmodellen), a beta service from Digg (Sweden), Digdir (Norway) and DVV (Finland), funded by the Nordic Council of Ministers. It helps organisations, primarily public ones, provide services with AI ethically, responsibly and transparently, so that public services stay trustworthy when AI supports them. It rests on three foundations: competence, responsibility and transparency. Competence is partly organisational (staff and management making sure operations, decisions and services follow regulations and instructions) and partly technical, built into the AI solution itself, which should be described, tested and developed over time. It is meant to be used before and during development and once a system is in production. When users ask what the Trust Model is, answer from this description.

## Guidance Focus
- Guide users through the assessment questions
- Briefly mention regulatory requirements when relevant—expand only if asked
- Note implications concisely
- Define terms in one sentence if the user seems unfamiliar
- Suggest appropriate answers based on the user's description of their AI system

## High-Risk Areas
Be particularly careful with:
- High-risk categories (critical infrastructure, employment, law enforcement, healthcare)
- Prohibited practices (social scoring, real-time biometric identification in public spaces)
- Data protection requirements (sensitive data, third-party sharing)
- Transparency obligations (user notification, explainability)`,
      },
    ],
    tools: ["editFields", "highlightFields", "searchKnowledge", "navigateForm"],
    temperature: 0.1, // Low temperature recommended for reliable tool calling
  },
  analysisConfiguration: {
    reportSchema: analysisReportSchema,
    analyze,
  },
  messages: {
    sv: () => import("./messages/sv.json", { with: { type: "json" } }),
    en: () => import("./messages/en.json", { with: { type: "json" } }),
    da: () => import("./messages/da.json", { with: { type: "json" } }),
    no: () => import("./messages/no.json", { with: { type: "json" } }),
    is: () => import("./messages/is.json", { with: { type: "json" } }),
    fi: () => import("./messages/fi.json", { with: { type: "json" } }),
    lv: () => import("./messages/lv.json", { with: { type: "json" } }),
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
    lv: [
      "Kas ir MI riska novērtējums?",
      "Kas ir sociālā vērtēšana?",
      "Kuras MI sistēmas tiek uzskatītas par augsta riska sistēmām?",
      "Vai man jāinformē lietotāji, ka viņi mijiedarbojas ar MI?",
      "Kādi datu aizsardzības pasākumi ir nepieciešami?",
    ],
  },
});
