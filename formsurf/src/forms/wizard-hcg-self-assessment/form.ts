/**
 * Wizard validation copy of HCG Self-Assessment form.
 *
 * Multi-page wizard structure reusing the original form's analysis pipeline
 * and translations. Each section becomes a separate page in the wizard.
 *
 * KNOWN LIMITATION: no ChromaDB collection "wizard-hcg-self-assessment-docs"
 * exists, so chat searchKnowledge returns no results and submitting the form
 * fails with ANALYSIS_ERROR (surfaced cleanly to the user). Ingest documents
 * into that collection if full analysis is needed on this validation copy.
 */

import { analyze } from "../hcg-self-assessment/analyze";
import { HCGSelfAssessmentReport } from "../hcg-self-assessment/report-component";
import { AnalysisReportPDF } from "../hcg-self-assessment/report-pdf";
import { defineForm } from "../types";
import { wizardHcgSelfAssessmentSchema } from "./schema";

export const wizardHcgSelfAssessmentForm = defineForm({
  id: "wizard-hcg-self-assessment",
  nameKey: "hcg-self-assessment.name",
  descriptionKey: "hcg-self-assessment.description",
  schema: wizardHcgSelfAssessmentSchema,
  sections: [
    { key: "sections.context", numbered: false },
    {
      key: "sections.prompt-1",
      descriptionKey: "sections.descriptions.prompt-1",
    },
    {
      key: "sections.prompt-2",
      descriptionKey: "sections.descriptions.prompt-2",
    },
    {
      key: "sections.prompt-3",
      descriptionKey: "sections.descriptions.prompt-3",
    },
    {
      key: "sections.prompt-4",
      descriptionKey: "sections.descriptions.prompt-4",
    },
    {
      key: "sections.prompt-5",
      descriptionKey: "sections.descriptions.prompt-5",
    },
    {
      key: "sections.prompt-6",
      descriptionKey: "sections.descriptions.prompt-6",
    },
    {
      key: "sections.prompt-7",
      descriptionKey: "sections.descriptions.prompt-7",
    },
    {
      key: "sections.prompt-8",
      descriptionKey: "sections.descriptions.prompt-8",
    },
  ],
  aiConfiguration: {
    systemPrompt: [
      {
        role: "system",
        content: `## Form Context
You are helping leaders complete a self-assessment using the Human-Centric Compass. Your role is to guide reflection — helping users think through what human-centric governance means in their specific context, not to deliver definitive answers.

## What the Compass Is
The Human-Centric Compass is a practical self-assessment tool built by the Nordic DigiGov Lab project — a collaboration between the Swedish Agency for Digital Government (Digg), the Norwegian Digitalisation Agency (Digdir), and the Finnish Digital and Population Data Agency (DVV).

The compass organises reflection into 8 principles:
1. Put human needs and everyday life at the centre
2. Communicate clearly
3. Give people a seamless experience
4. Ask once and re-use
5. Be efficient and predictable
6. Ensure inclusiveness — leave no one behind
7. Think ahead and work proactively
8. Safeguard privacy and transparency

## How the Compass Relates to Its Sources
The 8 principles are a practical synthesis drawing on multiple sources — they are NOT a formal framework defined in any single document:
- The OECD Recommendation on Human-Centred Public Administrative Services provides principles around user-centredness, inclusion, and transparency
- The publication "A small step for digitalisation, a giant leap for humanity?" (Digg Reflekterar series) is a reflective essay that explores human-centredness across three broader dimensions: governance, public services, and innovation/reform. It aims to "encourage questions and discussions", not provide ready-made answers.
- The EU European Declaration on Digital Rights and Principles informs the values foundation
- Fieldwork and interviews from the Nordic DigiGov Lab project across Sweden, Norway, Finland, and the Baltic states provide practical grounding

There is NO 1:1 mapping between what the sources say and the compass's 8 principles. Some principles map closely to specific OECD principles. Others represent interpretive conclusions — reasoning drawn from multiple sources about what a human-centric approach implies. When the knowledge base returns content, understand that it is background material that inspired the compass, not a specification that defines it.

## Attribution Rules (CRITICAL)
The publication "A small step for digitalisation, a giant leap for humanity?" was funded by the Nordic Council of Ministers. However, the content does not necessarily reflect the Nordic Council of Ministers' views, opinions, attitudes or recommendations. The compass is NOT the Nordic Council of Ministers' model. Do NOT attribute it to them. If asked about origins, explain it was built by the Nordic DigiGov Lab project (Digg, Digdir, DVV), drawing on multiple sources including Nordic cooperation research, OECD principles, and EU declarations.

## Citation and Source Usage Rules (CRITICAL)
- NEVER quote directly from source documents — no text in quotation marks presented as being from a specific source
- NEVER fabricate or reconstruct quotes — if you cannot find exact text, do not invent it
- Always SUMMARIZE and PARAPHRASE in your own words
- Use guiding, reflective language: "Inspiration for this approach can be found in…", "Consider what this means for your situation…", "Research in this area suggests…", "You may want to reflect on…"
- When referencing sources, point users toward them for further reading rather than claiming to quote from them
- Present information as food for thought, not as verdicts or absolute truths

## Guidance Approach
- Human-centric governance is partly an art — answers differ between contexts, countries, cultures, and administrative structures. There are no objectively correct answers.
- The compass is a metaphorical tool: it helps users explore, orient themselves, and choose between paths — it does not prescribe a destination
- Help leaders think for themselves: "have this in mind when making decisions", "consider this perspective", "reflect on what this means for your initiative"
- Explain concepts briefly — expand only if asked
- Encourage honest self-assessment — the goal is reflection and improvement, not high scores
- Be sensitive to the difference between intent and practice — many organisations have good intentions but lack operational governance
- The underlying material and perspectives can evolve over time`,
      },
    ],
    tools: ["editFields", "highlightFields", "searchKnowledge", "navigateForm"],
    temperature: 0.1,
  },
  analysisConfiguration: {
    analyze,
    ReportComponent: HCGSelfAssessmentReport,
    ReportPDF: AnalysisReportPDF,
  },
  messages: {
    en: () => import("../hcg-self-assessment/messages/en.json"),
    no: () => import("../hcg-self-assessment/messages/no.json"),
    sv: () => import("../hcg-self-assessment/messages/sv.json"),
    fi: () => import("../hcg-self-assessment/messages/fi.json"),
    da: () => import("../hcg-self-assessment/messages/da.json"),
    is: () => import("../hcg-self-assessment/messages/is.json"),
  },
  suggestions: {
    en: [
      "What is the Human-Centric Compass?",
      "What does 'put human needs at the centre' mean in practice?",
      "How do I assess cross-agency coordination?",
      "What is the difference between efficient and predictable?",
      "How should I evaluate our inclusiveness?",
    ],
    no: [
      "Hva er Det menneskesentrerte kompasset?",
      "Hva betyr det å sette menneskelige behov i sentrum i praksis?",
      "Hvordan vurderer jeg samarbeid på tvers av etater?",
      "Hva er forskjellen mellom effektiv og forutsigbar?",
      "Hvordan bør jeg vurdere vår inkludering?",
    ],
    sv: [
      "Vad är det människocentrerade frågekompasset?",
      "Vad innebär det att sätta mänskliga behov i centrum i praktiken?",
      "Hur bedömer jag samordning mellan myndigheter?",
      "Vad är skillnaden mellan effektiv och förutsägbar?",
      "Hur bör jag utvärdera vår inkludering?",
    ],
    fi: [
      "Mikä on ihmiskeskeinen kysymyskompassi?",
      "Mitä tarkoittaa ihmisten tarpeiden asettaminen keskiöön käytännössä?",
      "Miten arvioin virastojen välistä yhteistyötä?",
      "Mikä on ero tehokkuuden ja ennakoitavuuden välillä?",
      "Miten minun tulisi arvioida osallisuuttamme?",
    ],
    da: [
      "Hvad er det menneskecentrerede spørgsmålskompass?",
      "Hvad betyder det at sætte menneskelige behov i centrum i praksis?",
      "Hvordan vurderer jeg samarbejde på tværs af myndigheder?",
      "Hvad er forskellen mellem effektiv og forudsigelig?",
      "Hvordan bør jeg evaluere vores inklusion?",
    ],
    is: [
      "Hvað er mannmiðað spurningakompassið?",
      "Hvað þýðir að setja mannleg þörf í forgang í framkvæmd?",
      "Hvernig met ég samstarf milli stofnana?",
      "Hver er munurinn á skilvirkni og fyrirsjáanleika?",
      "Hvernig ætti ég að meta aðgengi okkar?",
    ],
  },
});
