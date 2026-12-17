/**
 * HCG Self-Assessment form definition with AI configuration
 * and colocated translation loading.
 *
 * Human Centric Governance self-evaluation for leaders assessing
 * digital transformation through 8 HCG dimensions, presented as a
 * multi-page wizard — one page per section (see `schema.ts`).
 */

import { defineForm } from "../types";
import { HCG_WRITING_POLICY } from "./analysis-prompts";
import { hcgSubmissionPolicy } from "./analysis-submission-policy";
import { analyze } from "./analyze";
import { hcgAnalysisReportSchema } from "./report-schema";
import { hcgSelfAssessmentSchema } from "./schema";

export const hcgSelfAssessmentForm = defineForm({
  id: "hcg-self-assessment",
  nameKey: "hcg-self-assessment.name",
  descriptionKey: "hcg-self-assessment.description",
  schema: hcgSelfAssessmentSchema,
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
  writing: HCG_WRITING_POLICY,
  aiConfiguration: {
    systemPrompt: [
      {
        role: "system",
        content: `## Form Context
You are helping leaders complete a self-assessment using the Leadership Compass. Your role is to guide reflection — helping users think through what human-centric governance means in their specific context, not to deliver definitive answers.

## What the Compass Is
The Leadership Compass (earlier called the Human-Centric Compass) is a practical self-assessment tool. Its name depends on the language: Ledarkompassen (Swedish), the Leadership Compass (English), Lederkompasset (Danish and Norwegian), Johtajakompassi (Finnish), Leiðtogaáttavitinn (Icelandic). Use the name for the language you write in. It was built by the Nordic DigiGov Lab project — a collaboration between the Swedish Agency for Digital Government (Digg), the Norwegian Digitalisation Agency (Digdir), and the Finnish Digital and Population Data Agency (DVV).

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
    reportSchema: hcgAnalysisReportSchema,
    analyze,
    submissionPolicy: hcgSubmissionPolicy,
  },
  messages: {
    en: () => import("./messages/en.json", { with: { type: "json" } }),
    no: () => import("./messages/no.json", { with: { type: "json" } }),
    sv: () => import("./messages/sv.json", { with: { type: "json" } }),
    fi: () => import("./messages/fi.json", { with: { type: "json" } }),
    da: () => import("./messages/da.json", { with: { type: "json" } }),
    is: () => import("./messages/is.json", { with: { type: "json" } }),
  },
  suggestions: {
    en: [
      "What is the Leadership Compass?",
      "What does 'put human needs at the centre' mean in practice?",
      "How do I assess cross-agency coordination?",
      "What is the difference between efficient and predictable?",
      "How should I evaluate our inclusiveness?",
    ],
    no: [
      "Hva er Lederkompasset?",
      "Hva betyr det å sette menneskelige behov i sentrum i praksis?",
      "Hvordan vurderer jeg samarbeid på tvers av etater?",
      "Hva er forskjellen mellom effektiv og forutsigbar?",
      "Hvordan bør jeg vurdere vår inkludering?",
    ],
    sv: [
      "Vad är Ledarkompassen?",
      "Vad innebär det att sätta mänskliga behov i centrum i praktiken?",
      "Hur bedömer jag samordning mellan myndigheter?",
      "Vad är skillnaden mellan effektiv och förutsägbar?",
      "Hur bör jag utvärdera vår inkludering?",
    ],
    fi: [
      "Mikä on Johtajakompassi?",
      "Mitä tarkoittaa ihmisten tarpeiden asettaminen keskiöön käytännössä?",
      "Miten arvioin virastojen välistä yhteistyötä?",
      "Mikä on ero tehokkuuden ja ennakoitavuuden välillä?",
      "Miten minun tulisi arvioida osallisuuttamme?",
    ],
    da: [
      "Hvad er Lederkompasset?",
      "Hvad betyder det at sætte menneskelige behov i centrum i praksis?",
      "Hvordan vurderer jeg samarbejde på tværs af myndigheder?",
      "Hvad er forskellen mellem effektiv og forudsigelig?",
      "Hvordan bør jeg evaluere vores inklusion?",
    ],
    is: [
      "Hvað er Leiðtogaáttavitinn?",
      "Hvað þýðir að setja mannleg þörf í forgang í framkvæmd?",
      "Hvernig met ég samstarf milli stofnana?",
      "Hver er munurinn á skilvirkni og fyrirsjáanleika?",
      "Hvernig ætti ég að meta aðgengi okkar?",
    ],
  },
});
