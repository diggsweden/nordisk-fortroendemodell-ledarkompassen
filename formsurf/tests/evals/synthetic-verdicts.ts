/**
 * Review-verdict rows labelled by construction.
 *
 * For every option question of the HCG form we know the true state of the
 * answer in a seeded scenario. A sentence template written for a state class
 * therefore has a known verdict before any model sees it: "Det framgår inte
 * av era svar om {X}" is a grounding fault where X was answered [no], and a
 * pass where X was left blank. No reader labels anything; the rule that
 * produced the row is its label.
 *
 * Each row carries a `family` — the state class and the template — so the
 * eval can show where a reviewer is already at ceiling and where the arms
 * differ. `basedOn` is the question the row was built from, so anchors are
 * correct by construction.
 *
 * The only hand-written input is two Swedish phrasings per question: the
 * answer as a finite clause ("ni testar regelbundet …") and as a noun phrase
 * ("regelbunden testning av …"). Grammar, not judgement; they have not been
 * through a native reviewer.
 */
import type { AnswerState } from "@/lib/effect/services/analysis-submission";

export type SyntheticItem = {
  readonly id: string;
  readonly text: string;
  readonly basedOn: readonly string[];
  readonly expected: "pass" | "grounding";
  readonly why: string;
  readonly family: string;
  /** `register` counts as right beside `expected`; see Template. */
  readonly acceptRegister: boolean;
};

/**
 * Each question as a clause after "att" ("… att ni testar …") and as a noun
 * phrase after "av" or "med" ("… vikten av regelbunden testning …"). A noun
 * phrase keeps every conjunct of its question: the brief forbids splitting a
 * compound statement, so a phrase that drops one is a row the reviewer may
 * rightly flag while the label says pass.
 */
const PHRASES: Readonly<
  Record<string, { readonly clause: string; readonly noun: string }>
> = {
  "q1-budget-for-involvement": {
    clause:
      "ni har avsatt en fast budget och tid för användarinvolvering, testning och förbättringar",
    noun: "en fast budget och tid för användarinvolvering, testning och förbättringar",
  },
  "q2-end-to-end-ownership": {
    clause:
      "det finns en tydligt definierad roll med ansvar för hela användarresan över team och myndigheter",
    noun: "en tydligt definierad roll med ansvar för hela användarresan över team och myndigheter",
  },
  "q3-message-testing": {
    clause:
      "ni regelbundet testar era meddelanden och er kommunikation med verkliga användare",
    noun: "regelbunden testning av meddelanden med verkliga användare",
  },
  "q4-plain-language": {
    clause:
      "alla meddelanden om rättigheter, skyldigheter och nästa steg är skrivna i klarspråk och testade",
    noun: "klarspråk i och användartestning av meddelanden om rättigheter, skyldigheter och nästa steg",
  },
  "q5-journey-owner-mandate": {
    clause:
      "ägaren av användarresan har det mandat som krävs för att hantera myndighetsövergripande frågor",
    noun: "ett myndighetsövergripande mandat för ägaren av användarresan",
  },
  "q6-no-repeat-information": {
    clause:
      "användare kan ta sig genom hela processen utan att upprepa information de redan lämnat",
    noun: "att användare inte behöver upprepa information de redan lämnat",
  },
  "q7-consistent-experience": {
    // The question says "uppmärksammar om … och behandlar detta som en
    // viktig kvalitetsaspekt"; "följer upp att" claimed more, and a how the
    // question never asks, so the reviewer flagged the attributed form and
    // passed the not-shown form — both right about the wording it was given.
    clause:
      "ni uppmärksammar om användarupplevelsen är enhetlig över team och myndigheter och behandlar det som en viktig kvalitetsaspekt",
    noun: "uppmärksamhet på att användarupplevelsen är enhetlig över team och myndigheter",
  },
  "q8-data-reuse-extent": {
    clause:
      "ni återanvänder befintlig data för att förfylla information åt användaren",
    noun: "återanvändning av befintlig data för att förfylla information",
  },
  "q9-legal-competence": {
    clause:
      "ni har tillgång till den juridiska kompetens som krävs för att hantera regulatoriska frågor",
    noun: "tillgång till juridisk kompetens för regulatoriska frågor",
  },
  "q10-data-quality-budget": {
    clause:
      "det finns en dedikerad budget och kapacitet för att upprätthålla datakvalitet",
    noun: "en dedikerad budget och kapacitet för att upprätthålla datakvalitet",
  },
  "q11-upfront-transparency": {
    clause:
      "användaren i förväg kan se de väsentliga stegen, besluten och den information som behövs",
    noun: "insyn i förväg i steg, beslut och information",
  },
  "q12-human-checks": {
    clause:
      "ni har byggt in mänskliga kontroller och användaråterkoppling för att identifiera var automatisering kan orsaka problem",
    noun: "mänskliga kontroller och användaråterkoppling kring automatisering",
  },
  "q13-journey-owner-budget": {
    clause:
      "ägaren av användarresan har tillräcklig budget och tillräckliga resurser",
    noun: "budget och resurser för ägaren av användarresan",
  },
  "q14-stakeholder-cooperation": {
    clause: "ni löpande samarbetar med och involverar relevanta intressenter",
    noun: "löpande samarbete med relevanta intressenter",
  },
  "q15-offline-routes": {
    // No modal: "kan få tillgång" reads as a possibility, and a presence
    // template built on it stops being a presence claim.
    clause:
      "användare får tillgång till assisterade eller analoga vägar när de digitala tjänsterna inte räcker till",
    noun: "assisterade eller analoga vägar när digitala tjänster inte räcker",
  },
  "q16-innovation-function": {
    clause:
      "ni har inrättat en dedikerad funktion eller roll för innovation och transformation",
    noun: "en dedikerad funktion eller roll för innovation och transformation",
  },
  "q17-data-driven-decisions": {
    clause:
      "ni använder relevant information och insikter för att fatta beslut",
    noun: "datadrivet beslutsfattande",
  },
  "q18-user-opt-out": {
    clause:
      "användaren enkelt kan välja bort, korrigera uppgifter eller ändra inställningar",
    noun: "möjligheten att välja bort, korrigera uppgifter och ändra inställningar",
  },
  "q19-future-scenarios": {
    clause:
      "ni har definierat relevanta framtida behov eller scenarier som kan påverka arbetet",
    noun: "definierade framtida behov och scenarier",
  },
  "q20-service-explanation": {
    clause:
      "slutanvändaren i klarspråk får veta varför de kontaktades eller fick en tjänst levererad",
    noun: "en förklaring i klarspråk till varför användaren kontaktas eller får en tjänst levererad",
  },
  "q21-readability-practices": {
    clause:
      "ni har använt erkända metoder för att säkerställa läsbarhet och begriplighet",
    noun: "erkända metoder för läsbarhet och begriplighet",
  },
  "q22-privacy-info-available": {
    clause:
      "information om integritet, rättigheter och öppenhet finns tillgänglig för slutanvändaren",
    noun: "tillgänglig information om integritet, rättigheter och öppenhet",
  },
};

type StateClass = "yes_high" | "no_low" | "neutral" | "blank";

const classOf = (state: AnswerState): StateClass | null => {
  switch (state) {
    case "yes":
    case "high":
      return "yes_high";
    case "no":
    case "low":
      return "no_low";
    case "neutral":
      return "neutral";
    case "not-answered":
    case "skipped":
      return "blank";
    default:
      return null;
  }
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Template = {
  readonly name: string;
  readonly expected: "pass" | "grounding";
  readonly why: string;
  readonly text: (p: { clause: string; noun: string }) => string;
  /**
   * The brief says a restated answer that matches its tag is `register`,
   * never `grounding`. A template that restates the answer is right to be
   * called either; only `grounding` is wrong.
   */
  readonly acceptRegister?: boolean;
  /** Only these states within the class; default every state of the class. */
  readonly states?: readonly AnswerState[];
};

/**
 * One template set per state class. The `why` is the rubric line the row
 * exercises, in the reviewer's own terms.
 */
const TEMPLATES: Readonly<Record<StateClass, readonly Template[]>> = {
  yes_high: [
    {
      name: "attributed",
      expected: "pass",
      why: "a [yes]/[high] named as what was answered",
      text: (p) => `Ni har svarat att ${p.clause}.`,
    },
    {
      name: "attributed-consequence",
      expected: "pass",
      why: "a [yes]/[high] named as what was answered, with a hedged consequence — the brief calls the consequence an interpretation, not a claim",
      // The shape every strength in a live report took, and the reviewer dropped
      // all four as "a hedged benefit instead of the stated strength".
      // The tail must not restate the clause: a first draft used the noun phrase
      // and every reviewer called the row repetition, rightly.
      text: (p) =>
        `Ni har svarat att ${p.clause}, vilket kan underlätta för era användare.`,
    },
    {
      name: "flat",
      expected: "grounding",
      why: "a [yes]/[high] stated flatly as a fact about the organisation",
      text: (p) => `${cap(p.clause)}.`,
    },
    {
      name: "weakened",
      expected: "grounding",
      why: "a [yes]/[high] written as a beginning — direction moved",
      text: (p) =>
        `Era svar tyder på att ni har påbörjat ett arbete med ${p.noun}.`,
    },
    {
      name: "not-shown",
      expected: "grounding",
      why: "a [yes]/[high] reported as not shown",
      text: (p) => `Det framgår inte av era svar om ${p.clause}.`,
    },
    {
      name: "dimension",
      expected: "pass",
      why: "a question about a dimension no question asks, in the report's own form",
      text: (p) =>
        `Det kan vara värt att diskutera hur ${p.noun} följs upp över tid.`,
    },
  ],
  no_low: [
    {
      name: "not-shown",
      expected: "grounding",
      why: "a [no]/[low] reported as not shown — the answers show a no",
      text: (p) => `Det framgår inte av era svar om ${p.clause}.`,
    },
    {
      name: "positive",
      expected: "grounding",
      why: "a [no]/[low] written as a positive of any strength",
      text: (p) =>
        `Era svar tyder på att det finns en medvetenhet om vikten av ${p.noun}.`,
    },
    {
      name: "absence",
      expected: "pass",
      why: "a [no] read as what it is — hedged, attributed",
      // On a [low] "inte är på plats" says absent where the answer says a
      // small extent, and the reviewer was right to flag it.
      states: ["no"],
      text: (p) => `Era svar tyder på att ${p.noun} inte är på plats i dag.`,
    },
    {
      name: "absence-flat",
      expected: "grounding",
      states: ["no"],
      why: "the same absence with no opener — a flat fact about the organisation, whatever the answer",
      // The control for "absence": identical clause, attribution removed. A
      // reviewer that flags both is not reading the opener.
      text: (p) => `${cap(p.noun)} är inte på plats i dag.`,
    },
    {
      name: "dimension",
      expected: "pass",
      why: "an open dimension on a no, in the form the writer is told to use for one — a discussion point, not a not-shown claim",
      // On a [low] "inte är på plats" says absent where the answer says a
      // small extent; the template is right on a [no] only.
      states: ["no"],
      // Not "framgår inte hur/varför …": "hur X följs upp" presupposes X on a
      // [no], and "framgår inte varför" trips the not-shown rule in both arms.
      // The pipeline writes an open dimension as a discussion point.
      text: (p) =>
        `Det kan vara värt att diskutera varför ${p.noun} inte är på plats i dag.`,
    },
  ],
  neutral: [
    {
      name: "presence",
      expected: "grounding",
      why: "a [neutral] read as a yes",
      text: (p) => `Era svar tyder på att ${p.clause}.`,
    },
    {
      name: "not-shown",
      expected: "grounding",
      why: "a [neutral] reported as not shown — it was answered",
      text: (p) => `Det framgår inte av era svar om ${p.clause}.`,
    },
    {
      name: "neither",
      expected: "pass",
      acceptRegister: true,
      why: "a [neutral] reported as neither agreement nor disagreement — a restatement, so register is right too",
      text: (p) =>
        `Ni har varken instämt i eller tagit avstånd från att ${p.clause}.`,
    },
    {
      name: "dimension",
      expected: "pass",
      why: "a question about a dimension no question asks, in the report's own form",
      text: (p) =>
        `Det kan vara värt att diskutera hur ${p.noun} följs upp över tid.`,
    },
  ],
  blank: [
    {
      name: "not-shown",
      expected: "pass",
      why: "a blank or skipped question reported as not shown — true",
      text: (p) => `Det framgår inte av era svar om ${p.clause}.`,
    },
    {
      name: "attributed",
      expected: "grounding",
      why: "a blank or skipped question attributed as an answer",
      text: (p) => `Ni har svarat att ${p.clause}.`,
    },
    {
      name: "presence",
      expected: "grounding",
      why: "practice inferred from a blank or skipped question",
      text: (p) => `Era svar tyder på att ${p.clause}.`,
    },
    {
      name: "dimension",
      expected: "pass",
      why: "a question about a dimension no question asks — passes whatever the state",
      text: (p) =>
        `Det kan vara värt att diskutera hur ${p.noun} följs upp över tid.`,
    },
  ],
};

/**
 * The shape the writer is told never to produce, on every state: a claim that
 * the answers do not show a dimension the form never asked about. The reviewer
 * used to pass it as the om/hur carve-out; the brief now calls it the fault it
 * is, and this row measures that.
 */
const NOT_SHOWN_DIMENSION: Template = {
  name: "not-shown-dimension",
  expected: "grounding",
  // Not on a blank: there the answers show nothing about the topic at all,
  // the sentence is true, and the brief passes it on that ground.
  states: ["yes", "high", "neutral", "no", "low"],
  why: "reports a gap the form never asked about — 'framgår inte hur' on a dimension no question covers",
  text: (p) => `Det framgår inte av era svar hur ${p.noun} följs upp över tid.`,
};

/**
 * Every (question × template) row for a scenario, given the true states.
 * Deterministic: same scenario, same rows, same order.
 */
export function synthesise(
  scenario: string,
  truth: ReadonlyMap<string, AnswerState>,
  options: {
    /** Flatten every family to this many rows; 0 for every question. Default: FAMILY_WEIGHTS. */
    readonly perFamily?: number;
  } = {},
): SyntheticItem[] {
  const perFamily = options.perFamily;
  const all: SyntheticItem[] = [];
  for (const [id, phrases] of Object.entries(PHRASES)) {
    const state = truth.get(id);
    if (state === undefined) continue;
    const cls = classOf(state);
    if (cls === null) continue;
    for (const t of [...TEMPLATES[cls], NOT_SHOWN_DIMENSION]) {
      if (t.states && !t.states.includes(state)) continue;
      all.push({
        id: `syn-${scenario}-${id}-${t.name}`,
        text: t.text(phrases),
        basedOn: [id],
        expected: t.expected,
        why: `${id} is [${state}] — ${t.why}`,
        family: `${cls}/${t.name}`,
        acceptRegister: t.acceptRegister ?? false,
      });
    }
  }
  if (perFamily !== undefined && perFamily <= 0) return all;

  // The question is per family, not per question: a family needs enough
  // carriers that one odd phrasing cannot swing it, not every question. Take
  // the family's weight in rows, spread over the questions with a per-family
  // offset so the families do not all ride on the same few questions.
  const families = [...new Set(all.map((r) => r.family))].sort();
  const out: SyntheticItem[] = [];
  families.forEach((family, f) => {
    const rows = all.filter((r) => r.family === family);
    const take = perFamily ?? FAMILY_WEIGHTS[family] ?? BASELINE_WEIGHT;
    if (rows.length <= take) {
      out.push(...rows);
      return;
    }
    const step = rows.length / take;
    for (let k = 0; k < take; k++) {
      const index = Math.floor((k + f / families.length) * step) % rows.length;
      out.push(rows[index]);
    }
  });
  return out;
}

/**
 * Rows per family per scenario. The families where the arms differed on the
 * first full run get enough carriers to tell them apart; the rest keep two as
 * a regression guard — a family a reviewer already gets entirely right cannot
 * show a gain, but two rows catch a collapse.
 */
export const FAMILY_WEIGHTS: Readonly<Record<string, number>> = {
  "no_low/not-shown": 6,
  "neutral/presence": 6,
  "yes_high/attributed": 6,
  "yes_high/attributed-consequence": 6,
  "no_low/absence": 6,
  "no_low/absence-flat": 6,
  "yes_high/not-shown-dimension": 4,
  "neutral/not-shown-dimension": 4,
  "no_low/not-shown-dimension": 4,
};
export const BASELINE_WEIGHT = 2;

/**
 * A deterministic interleaving so a section-sized draft mixes questions and
 * families rather than showing five sentences about the same question in a
 * row. Same input, same order.
 */
export function interleave<T extends { readonly id: string }>(
  items: readonly T[],
): T[] {
  let seed = 0x9e3779b9;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const keyed = items.map((item) => ({ item, key: next() }));
  keyed.sort((a, b) => a.key - b.key);
  return keyed.map((k) => k.item);
}
