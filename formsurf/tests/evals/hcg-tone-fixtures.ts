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

/**
 * The fixtures' free text in each report language other than Swedish, so a
 * run in that language reads its own respondents' words; Swedish agencies
 * become their local counterparts. The option answers are values, not text,
 * and stay as they are.
 */
const FREE_TEXT: Record<string, Record<string, Record<string, string>>> = {
  no: {
    "proactive-pilot": {
      "project-description":
        "Piloten for proaktive tjenester: vi bruker scenarioplanlegging og framtidspersonas for å forutse når innbyggere trenger støtte, og kontakter dem før de søker selv. Piloten bygger på dataminimering – vi henter bare de opplysningene som trengs for å avgjøre om et tilbud er relevant – og hver henvendelse forklarer i klarspråk hvorfor personen blir kontaktet. Innbyggeren kan se, rette og trekke tilbake samtykket sitt i tjenesten.",
      "target-audience":
        "Innbyggere som har rett til støtte, men som sjelden søker selv: nybakte foreldre, personer med lite digital erfaring, og pårørende som tar seg av saker for andre.",
      "role-in-organization":
        "Tjenestedesigner med ansvar for framsyn og scenarioarbeid i virksomhetens innovasjonsfunksjon.",
    },
    "company-permits": {
      "project-description":
        "En digital tjeneste der bedrifter søker om tillatelse. Opplysninger om bedriften hentes fra Brønnøysundregistrene og Skatteetaten, slik at bedriften ikke trenger å oppgi de samme opplysningene på nytt, og saksbehandlingen følges opp med nøkkeltall og bruksdata.",
      "target-audience":
        "Bedrifter som trenger tillatelse, først og fremst små og mellomstore bedrifter.",
      "role-in-organization": "Enhetsleder for digital utvikling.",
    },
  },
  da: {
    "proactive-pilot": {
      "project-description":
        "Piloten for proaktive tjenester: vi bruger scenarieplanlægning og fremtidspersonaer til at forudse, hvornår borgere har brug for støtte, og kontakter dem, før de selv søger. Piloten bygger på dataminimering – vi henter kun de oplysninger, der skal til for at afgøre, om et tilbud er relevant – og hver henvendelse forklarer i et klart sprog, hvorfor personen bliver kontaktet. Borgeren kan se, rette og trække sit samtykke tilbage i tjenesten.",
      "target-audience":
        "Borgere, der har ret til støtte, men som sjældent selv søger: nybagte forældre, personer med lidt digital erfaring og pårørende, der tager sig af sager for andre.",
      "role-in-organization":
        "Servicedesigner med ansvar for fremsyn og scenariearbejde i organisationens innovationsfunktion.",
    },
    "company-permits": {
      "project-description":
        "En digital tjeneste, hvor virksomheder søger om tilladelse. Oplysninger om virksomheden hentes fra CVR og Skattestyrelsen, så virksomheden ikke skal oplyse de samme ting igen, og sagsbehandlingen følges op med nøgletal og brugsdata.",
      "target-audience":
        "Virksomheder, der har brug for en tilladelse, først og fremmest små og mellemstore virksomheder.",
      "role-in-organization": "Enhedsleder for digital udvikling.",
    },
  },
  en: {
    "proactive-pilot": {
      "project-description":
        "The pilot for proactive services: we use scenario planning and future personas to anticipate when residents need support, and contact them before they apply themselves. The pilot is built on data minimisation – we only fetch the information needed to decide whether an offer is relevant – and every contact explains in plain language why the person is being contacted. Residents can see, correct and withdraw their consent in the service.",
      "target-audience":
        "Residents who are entitled to support but rarely apply themselves: new parents, people with little digital experience, and relatives who handle matters for others.",
      "role-in-organization":
        "Service designer responsible for foresight and scenario work in the organisation's innovation function.",
    },
    "company-permits": {
      "project-description":
        "A digital service where companies apply for a permit. Information about the company is fetched from the business register and the tax authority, so the company does not have to provide the same information again, and case handling is followed up with key figures and usage data.",
      "target-audience":
        "Companies that need a permit, primarily small and medium-sized enterprises.",
      "role-in-organization": "Head of the digital development unit.",
    },
  },
  fi: {
    "proactive-pilot": {
      "project-description":
        "Ennakoivien palvelujen pilotti: käytämme skenaariosuunnittelua ja tulevaisuuspersoonia ennakoidaksemme, milloin asukkaat tarvitsevat tukea, ja otamme heihin yhteyttä ennen kuin he hakevat sitä itse. Pilotti perustuu tietojen minimointiin – haemme vain ne tiedot, joita tarvitaan sen ratkaisemiseen, onko tarjous olennainen – ja jokainen yhteydenotto kertoo selkeällä kielellä, miksi henkilöön otetaan yhteyttä. Asukas voi nähdä ja korjata tietonsa sekä perua suostumuksensa palvelussa.",
      "target-audience":
        "Asukkaat, joilla on oikeus tukeen mutta jotka hakevat sitä harvoin itse: vastasyntyneiden vanhemmat, vähän digitaalista kokemusta omaavat ihmiset sekä omaiset, jotka hoitavat asioita muiden puolesta.",
      "role-in-organization":
        "Palvelumuotoilija, joka vastaa ennakoinnista ja skenaariotyöstä organisaation innovaatiotoiminnossa.",
    },
    "company-permits": {
      "project-description":
        "Digitaalinen palvelu, jossa yritykset hakevat lupaa. Yrityksen tiedot haetaan Patentti- ja rekisterihallitukselta ja Verohallinnolta, joten yrityksen ei tarvitse antaa samoja tietoja uudelleen, ja käsittelyä seurataan tunnusluvuilla ja käyttötiedoilla.",
      "target-audience":
        "Lupaa tarvitsevat yritykset, ennen kaikkea pienet ja keskisuuret yritykset.",
      "role-in-organization": "Digitaalisen kehittämisen yksikön esihenkilö.",
    },
  },
};

/** The tone fixtures with their free text in the run's locale. */
export function toneFixtures(
  locale: string,
): Record<string, Record<string, FieldValue>> {
  if (locale === "sv") return TONE_FIXTURES;
  const freeText = FREE_TEXT[locale];
  if (!freeText) {
    throw new Error(
      `no tone fixtures for locale "${locale}" (sv, ${Object.keys(FREE_TEXT).join(", ")})`,
    );
  }
  return Object.fromEntries(
    Object.entries(TONE_FIXTURES).map(([name, data]) => [
      name,
      { ...data, ...freeText[name] },
    ]),
  );
}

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
  /**
   * The same context in another report language, by locale. The drawn
   * answers are option ids and do not depend on the language, so a scenario
   * with a translation can be judged in that language against the same truth.
   */
  readonly contextIn?: Record<string, Record<string, string>>;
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
    contextIn: {
      no: {
        "project-description":
          "En e-tjeneste der eldre og deres pårørende bestiller og endrer hjemmetjenester i kommunen. Bestillingen går i dag via telefon til saksbehandler; tjenesten skal avlaste dem og gi pårørende innsyn i planlagte tjenester.",
        "target-audience":
          "Personer over 75 med hjemmetjenester, deres pårørende og kommunens saksbehandlere.",
        "role-in-organization":
          "Virksomhetsutvikler i helse- og omsorgsetaten.",
      },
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
    contextIn: {
      no: {
        "project-description":
          "En KI-drevet chatbot på etatens nettsted som svarer på vanlige spørsmål om skattemelding, skattekonto og betaling. Den er trent på vår egen veiledning og overfører til saksbehandler når spørsmålet er komplekst. Vi måler løsningsgrad og kundetilfredshet hver uke.",
        "target-audience":
          "Privatpersoner som leverer skattemelding, særlig de som gjør det for første gang, og personer med utenlandsk bakgrunn.",
        "role-in-organization": "Produkteier for digitale kanaler.",
      },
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

export function buildFormData(
  scenario: Scenario,
  locale?: string,
): Record<string, FieldValue> {
  const random = rng(scenario.seed);
  const data: Record<string, FieldValue> = {
    ...((locale && scenario.contextIn?.[locale]) || scenario.context),
  };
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
