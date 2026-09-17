/**
 * Fixtures for the HCC tone eval, shared with the samples renderer.
 *
 * Kept out of the test files so both the eval that generates the reports and
 * the renderer that writes them as Markdown for an independent reader can
 * show the same answers: a reviewer has to be able to check every sentence
 * against what was actually answered.
 */
import type { FieldValue } from "@/forms/types";

export const TONE_FIXTURES: Record<string, Record<string, FieldValue>> = {
  // Same submission as the coverage eval: only principles 7 and 8 answered.
  "proactive-pilot": {
    "project-description":
      "Proaktiva tjänster-piloten: vi använder scenarioplanering och framtidspersonas för att förutse när invånare behöver stöd, och kontaktar dem innan de själva ansöker. Piloten bygger på dataminimering — vi hämtar bara de uppgifter som krävs för att avgöra om ett erbjudande är relevant — och varje utskick förklarar i klarspråk varför personen kontaktas. Invånaren kan se, rätta och återkalla sitt samtycke i tjänsten.",
    "target-audience":
      "Invånare som har rätt till stöd men sällan ansöker själva: nyblivna föräldrar, personer med nedsatt digital vana, och anhöriga som sköter ärenden för någon annan.",
    "role-in-organization":
      "Tjänstedesigner med ansvar för framsyn och scenarioarbete i myndighetens innovationsfunktion.",
    "q16-innovation-function": "yes",
    "q19-future-scenarios": "yes",
    "q20-service-explanation": "yes-automatically",
    "q21-readability-practices": "yes",
    "q22-privacy-info-available": "yes",
    "q18-user-opt-out": "partially-on-request",
  },
  // The client's fictitious case, reconstructed from the sentences they quoted.
  "company-permits": {
    "project-description":
      "En digital tjänst där företag ansöker om tillstånd. Uppgifter om företaget hämtas från Bolagsverket och Skatteverket så att företaget inte behöver lämna samma uppgifter igen, och handläggningen följs upp med nyckeltal och användningsdata.",
    "target-audience":
      "Företag som behöver tillstånd, främst små och medelstora företag.",
    "role-in-organization": "Enhetschef för digital utveckling.",
    "q1-budget-for-involvement": "3",
    "q2-end-to-end-ownership": "2",
    "q3-message-testing": "2",
    "q4-plain-language": "4",
    "q5-journey-owner-mandate": "3",
    "q6-no-repeat-information": "5",
    "q7-consistent-experience": "2",
    "q8-data-reuse-extent": "4",
    "q9-legal-competence": "d",
    "q10-data-quality-budget": "yes",
    "q11-upfront-transparency": "4",
    "q12-human-checks": "no",
    "q13-journey-owner-budget": "3",
    "q14-stakeholder-cooperation": "yes",
    "q15-offline-routes": "3",
    "q16-innovation-function": "no",
    "q17-data-driven-decisions": "5",
    "q18-user-opt-out": "partially-on-request",
    "q19-future-scenarios": "dont-know",
    "q20-service-explanation": "yes-automatically",
    "q21-readability-practices": "no",
    "q22-privacy-info-available": "yes",
  },
};

// =============================================================================
// Seeded sample submissions
// =============================================================================

/** mulberry32 — small, deterministic, good enough to vary answers. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(random: () => number, options: readonly T[]): T =>
  options[Math.floor(random() * options.length)];

const LIKERT = [
  "q1-budget-for-involvement",
  "q2-end-to-end-ownership",
  "q3-message-testing",
  "q4-plain-language",
  "q5-journey-owner-mandate",
  "q6-no-repeat-information",
  "q7-consistent-experience",
  "q11-upfront-transparency",
  "q13-journey-owner-budget",
  "q15-offline-routes",
  "q17-data-driven-decisions",
] as const;
const YES_NO = [
  "q10-data-quality-budget",
  "q12-human-checks",
  "q14-stakeholder-cooperation",
  "q16-innovation-function",
  "q21-readability-practices",
  "q22-privacy-info-available",
] as const;
const THREE_WAY = ["q18-user-opt-out", "q20-service-explanation"] as const;

export type Scenario = {
  readonly name: string;
  readonly seed: number;
  /** Bias of the agreement scales: which values to draw from. */
  readonly scale: readonly string[];
  readonly context: Record<string, string>;
};

export const SCENARIOS: readonly Scenario[] = [
  {
    name: "hemtjanst-bokning",
    seed: 11,
    scale: ["2", "3", "3", "4", "dont-know"],
    context: {
      "project-description":
        "En e-tjänst där äldre och deras anhöriga bokar och ändrar hemtjänstinsatser i kommunen. Bokningen går i dag via telefon till biståndshandläggare; tjänsten ska avlasta dem och ge anhöriga insyn i planerade insatser.",
      "target-audience":
        "Personer över 75 med hemtjänst, deras anhöriga och kommunens biståndshandläggare.",
      "role-in-organization": "Verksamhetsutvecklare på socialförvaltningen.",
    },
  },
  {
    name: "skattechatt",
    seed: 23,
    scale: ["4", "4", "5", "5", "5"],
    context: {
      "project-description":
        "En AI-driven chattbot på myndighetens webbplats som svarar på vanliga frågor om deklaration, skattekonto och betalning. Den är tränad på vår egen vägledning och lämnar över till handläggare när frågan är komplex. Vi mäter lösningsgrad och kundnöjdhet varje vecka.",
      "target-audience":
        "Privatpersoner som deklarerar, särskilt förstagångsdeklaranter och personer med utländsk bakgrund.",
      "role-in-organization": "Produktägare för digitala kanaler.",
    },
  },
  {
    name: "forskoleansokan",
    seed: 37,
    scale: ["1", "1", "2", "2", "3"],
    context: {
      "project-description":
        "Vi bygger om ansökan till förskola. I dag fyller föräldrar i en pdf-blankett som skickas med post eller e-post, och handläggningen sker i ett äldre verksamhetssystem utan integration mot folkbokföringen.",
      "target-audience":
        "Vårdnadshavare till barn 1–5 år i kommunen, inklusive nyinflyttade och personer med begränsade kunskaper i svenska.",
      "role-in-organization":
        "Handläggare på barn- och utbildningsförvaltningen.",
    },
  },
];

export function buildFormData(scenario: Scenario): Record<string, FieldValue> {
  const random = rng(scenario.seed);
  const data: Record<string, FieldValue> = { ...scenario.context };
  for (const id of LIKERT) data[id] = pick(random, scenario.scale);
  for (const id of YES_NO) data[id] = pick(random, ["yes", "no", "no", "yes"]);
  for (const id of THREE_WAY)
    data[id] = pick(random, [
      "yes-automatically",
      "partially-on-request",
      "no",
    ]);
  data["q8-data-reuse-extent"] = pick(random, ["1", "2", "3", "4", "5"]);
  data["q9-legal-competence"] = pick(random, ["a", "b", "c", "d", "e"]);
  data["q19-future-scenarios"] = pick(random, ["yes", "no", "dont-know"]);
  return data;
}
