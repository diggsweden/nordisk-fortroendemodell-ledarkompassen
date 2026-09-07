/**
 * Grounding: what the code knows about the answers, applied to what the model
 * wrote.
 *
 * The submission carries the state of every answer ([yes], [no], [neutral],
 * [not answered], …) and a ready-made evidence sentence per option question.
 * Three things follow from that without a model:
 *
 * 1. The per-principle observations are written here, from the evidence
 *    sentences, so a report can never say "the answers do not show" about a
 *    question the respondents answered "No" to. The model writes only the
 *    summary and the discussion points.
 * 2. Where a string rests only on free text, "you answered that" becomes "you
 *    describe that" by substitution — the register's phrasing for free text,
 *    applied without a model call.
 * 3. "It is not shown whether …" about a question the respondents answered
 *    no, low or neutral is a misreport. It is recognised by its words: the
 *    clause shares content words with that question's text (an open question
 *    about something the form never asks passes). Code replaces the sentence
 *    with the answer's own evidence sentence (`groundDraft`); what
 *    `checkGrounding` still reports — that, and "you answered that" resting
 *    on nothing but blank questions — feeds the same string-level repair as
 *    the register lint, each finding carrying the cited answers' sentences.
 *
 * Pure functions, no `server-only` import, so they are unit-tested directly.
 */
import type {
  AnalysisSubmission,
  AnswerState,
} from "@/lib/effect/services/analysis-submission";
import {
  displayTerm,
  excerptAround,
  type LintFinding,
  termRegex,
} from "./analysis-register";
import { HCG_PRINCIPLES } from "./query-planner";

// =============================================================================
// Observations
// =============================================================================

/**
 * The evidence sentences of one principle's option questions, in form order:
 * what the respondents chose, quoted with the question, and which questions
 * they left blank. Free text has no sentence and is left to the summary.
 */
export function observationsFor(
  submission: AnalysisSubmission | undefined,
  sectionKey: string,
): string[] {
  const section = submission?.sections.find((s) => s.sectionKey === sectionKey);
  if (!section) return [];
  return section.answers.flatMap((a) => (a.evidence ? [a.evidence] : []));
}

const sectionKeyFor = (areaNumber: number): string | undefined =>
  HCG_PRINCIPLES.find((p) => p.number === areaNumber)?.tag;

/**
 * True when some question of this principle has a chosen answer — including
 * "don't know" and "not relevant", which are answers the respondents gave.
 * A principle with none of those has nothing to estimate a level, a risk or a
 * score from, and the renderers say so instead of printing one.
 */
function answeredIn(
  submission: AnalysisSubmission | undefined,
  sectionKey: string,
): boolean {
  const section = submission?.sections.find((s) => s.sectionKey === sectionKey);
  return (
    section?.answers.some((a) => CHOSEN.has(a.state as AnswerState)) ?? false
  );
}

/**
 * Each area with its `keyObservations` written from its principle's answers,
 * and whether that principle was answered at all.
 */
export function withObservations<T extends { readonly areaNumber: number }>(
  areas: readonly T[],
  submission: AnalysisSubmission | undefined,
): Array<T & { keyObservations: string[]; answered: boolean }> {
  return areas.map((area) => {
    const sectionKey = sectionKeyFor(area.areaNumber) ?? "";
    return {
      ...area,
      keyObservations: observationsFor(submission, sectionKey),
      answered: answeredIn(submission, sectionKey),
    };
  });
}

// =============================================================================
// Scoped walk
// =============================================================================

/** Keys whose strings the model did not write, or that are not prose. */
const SKIP_KEYS = new Set([
  "areaName",
  "relatedAreas",
  "basedOn",
  "keyObservations",
]);

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  value !== null && typeof value === "object" && !Array.isArray(value);

type Answers = {
  readonly states: ReadonlyMap<string, AnswerState>;
  readonly evidence: ReadonlyMap<string, string>;
  readonly labels: ReadonlyMap<string, string>;
  readonly idsOf: (sectionKey: string | undefined) => string[];
};

function answersOf(submission: AnalysisSubmission): Answers {
  const states = new Map<string, AnswerState>();
  const evidence = new Map<string, string>();
  const labels = new Map<string, string>();
  for (const section of submission.sections) {
    for (const answer of section.answers) {
      states.set(answer.id, answer.state);
      labels.set(answer.id, answer.label);
      if (answer.evidence) evidence.set(answer.id, answer.evidence);
    }
  }
  return {
    states,
    evidence,
    labels,
    idsOf: (sectionKey) =>
      submission.sections
        .find((s) => s.sectionKey === sectionKey)
        ?.answers.map((a) => a.id) ?? [],
  };
}

type Visit = (text: string, path: string, scope: readonly string[]) => string;

/**
 * Visits every model-written string of a draft — an array of area drafts, a
 * synthesis draft or a whole report — with the ids of the answers it rests
 * on, and returns a copy with each string replaced by what the visitor
 * returns. Scope, from the inside out: the string's object's `basedOn` when
 * it cites known ids; else its principle's own questions when the object
 * carries an `areaNumber` (the free-text context questions never count as
 * answers); else the whole submission.
 */
function mapScopedStrings<T>(draft: T, answers: Answers, visit: Visit): T {
  const walk = (
    value: unknown,
    path: string,
    scope: readonly string[],
  ): unknown => {
    if (typeof value === "string") return visit(value, path, scope);
    if (Array.isArray(value)) {
      return value.map((item, index) =>
        walk(item, `${path}[${String(index)}]`, scope),
      );
    }
    if (!isNode(value)) return value;

    let own = scope;
    if (typeof value.areaNumber === "number") {
      own = answers.idsOf(sectionKeyFor(value.areaNumber));
    } else if (Array.isArray(value.basedOn)) {
      const known = value.basedOn.filter(
        (id): id is string => typeof id === "string" && answers.states.has(id),
      );
      if (known.length > 0) own = known;
    }
    const out: Node = {};
    for (const [key, nested] of Object.entries(value)) {
      out[key] = SKIP_KEYS.has(key)
        ? nested
        : walk(nested, path ? `${path}.${key}` : key, own);
    }
    return out;
  };
  return walk(draft, "", [...answers.states.keys()]) as T;
}

const CHOSEN = new Set<AnswerState>([
  "yes",
  "no",
  "low",
  "neutral",
  "high",
  "choice",
  "skipped",
]);

type ScopeView = {
  readonly hasChosen: boolean;
  readonly hasText: boolean;
  /** "q12-human-checks: no — Ni har svarat ”Nej” på frågan ”…”; …" */
  readonly described: string;
};

function viewScope(scope: readonly string[], answers: Answers): ScopeView {
  const stateOf = (id: string) => answers.states.get(id) as AnswerState;
  return {
    hasChosen: scope.some((id) => CHOSEN.has(stateOf(id))),
    hasText: scope.some((id) => stateOf(id) === "text"),
    described: scope
      .map((id) => {
        const sentence = answers.evidence.get(id);
        return `${id}: ${answers.states.get(id) ?? "unknown"}${sentence ? ` — ${sentence}` : ""}`;
      })
      .join("; "),
  };
}

// =============================================================================
// Phrases per language
// =============================================================================

type Phrases = {
  /** "The answers do not show …": claims the question is blank. */
  readonly notShown: RegExp;
  /** Any "you answered" form, for the fabrication check. */
  readonly attribution: RegExp;
  /** "You answered that …" with the subject, so it can be rewritten. */
  readonly attributionClause: RegExp;
  /** A negation: claims the answer was no or disagree. */
  readonly negation: RegExp;
  /** The sanctioned wording for a neutral or don't-know answer. */
  readonly neutralMarker: RegExp;
  /** A verbatim quoted answer, as code writes it; never re-judged. */
  readonly quotedAnswer: RegExp;
  /** "The self-assessment does not ask about …": claims the form has no such question. */
  readonly unasked: RegExp;
  /** "Your answers suggest that", with the same case as the attribution it replaces. */
  readonly answersSuggest: readonly [upper: string, lower: string];
  /** "It is not shown by your answers", the sanctioned wording for a blank; replaces "the form does not ask". */
  readonly notShownPhrase: readonly [upper: string, lower: string];
  /** Groups a report may only name if the respondents did. */
  readonly groups: readonly string[];
};

const PHRASES: Readonly<Record<string, Phrases>> = {
  sv: {
    notShown:
      /framgår (?:det )?(?:\p{L}+ )?inte (?:\p{L}+ )?av (?:era|dina) svar|framgår (?:det )?(?:\p{L}+ )?inte (?:\p{L}+ )?av svaren|framgår (?:det )?(?:\p{L}+ )?inte (?:heller |dock |vidare |alltså )?(?:om|hur|vem|vad|vilka|när|var)(?!\p{L})|självskattningen (?:kan )?inte visa|kan självskattningen inte visa|era svar täcker inte|svaren täcker inte|inte besvarat|har inte svarat|inte har svarat|inte tagit ställning|obesvarad\p{L}*/giu,
    attribution: /har svarat att|har svarat ”|svarade att/giu,
    attributionClause: /(?<!\p{L})[Nn]i (?:har svarat|svarade) att/gu,
    negation:
      /(?<!\p{L})(?:inte|saknar|saknas|ingen|inga|varken|oklart|oklar|otydlig\p{L}*|osäker\p{L}*)(?!\p{L})/iu,
    // Only the sanctioned wording counts as neutral; a bare "varken X eller Y"
    // is a negation.
    neutralMarker: /varken instämmer|vet inte|inte relevant|tagit ställning/iu,
    quotedAnswer: /har svarat ”|har inte (?:besvarat|tagit ställning)/iu,
    unasked: /självskattningen (?:frågar|täcker) inte|formuläret frågar inte/iu,
    answersSuggest: ["Era svar tyder på att", "era svar tyder på att"],
    notShownPhrase: [
      "Det framgår inte av era svar",
      "det framgår inte av era svar",
    ],
    groups: [
      "funktionsnedsättning*",
      "funktionsnedsatta",
      "äldre",
      "nyanlända",
      "invandrare",
      "asylsökande",
      "barn",
      "ungdomar",
      "unga",
      "anhöriga",
      "vårdpersonal",
      "personer med annat modersmål",
      "språksvaga",
      "digital vana",
      "digitalt ovana",
      "anställda",
      "medarbetare",
    ],
  },
  en: {
    notShown:
      /do(?:es)? not show|did not answer|not answered|unanswered|left blank|did not take a position/giu,
    attribution: /you (?:have )?answered|you stated|you said/giu,
    attributionClause: /(?<!\p{L})[Yy]ou (?:have )?answered that/gu,
    negation: /(?<!\p{L})(?:not|no|lack\p{L}*|unclear)(?!\p{L})/iu,
    neutralMarker: /neither|don't know|do not know|not relevant/iu,
    quotedAnswer: /you answered “|did not (?:answer|take a position)/iu,
    unasked: /the (?:self-assessment|form) does not (?:ask|cover)/iu,
    answersSuggest: ["Your answers suggest that", "your answers suggest that"],
    notShownPhrase: ["Your answers do not show", "your answers do not show"],
    groups: [
      "people with disabilities",
      "the elderly",
      "older people",
      "children",
      "young people",
      "immigrants",
      "asylum seekers",
      "relatives",
      "care staff",
    ],
  },
  no: {
    notShown:
      /fremgår ikke|går ikke fram|ikke besvart|har ikke svart|ikke tatt stilling/giu,
    attribution: /har svart at|har svart «/giu,
    attributionClause: /(?<!\p{L})[Dd]ere har svart at/gu,
    negation: /(?<!\p{L})(?:ikke|mangler|uklart)(?!\p{L})/iu,
    neutralMarker: /hverken|vet ikke|ikke relevant/iu,
    quotedAnswer: /har svart «|har ikke (?:besvart|tatt stilling)/iu,
    unasked: /selvevalueringen spør ikke/iu,
    answersSuggest: ["Svarene deres tyder på at", "svarene deres tyder på at"],
    notShownPhrase: [
      "Det går ikke fram av svarene deres",
      "det går ikke fram av svarene deres",
    ],
    groups: [
      "funksjonsnedsettelse*",
      "funksjonshemmede",
      "eldre",
      "nyankomne",
      "innvandrere",
      "asylsøkere",
      "barn",
      "ungdom",
      "unge",
      "pårørende",
      "helsepersonell",
      "personer med annet morsmål",
      "digital kompetanse",
      "digitalt uvante",
      "ansatte",
      "medarbeidere",
    ],
  },
  da: {
    notShown:
      /fremgår ikke|ikke besvaret|har ikke svaret|ikke taget stilling/giu,
    attribution: /har svaret,? at|har svaret ”/giu,
    attributionClause: /(?<!\p{L})I har svaret,? at/gu,
    negation: /(?<!\p{L})(?:ikke|mangler|uklart)(?!\p{L})/iu,
    neutralMarker: /hverken|ved ikke|ikke relevant/iu,
    quotedAnswer: /har svaret ”|har ikke (?:besvaret|taget stilling)/iu,
    unasked: /selvevalueringen spørger ikke/iu,
    answersSuggest: ["Jeres svar tyder på, at", "jeres svar tyder på, at"],
    notShownPhrase: [
      "Det fremgår ikke af jeres svar",
      "det fremgår ikke af jeres svar",
    ],
    groups: [
      "funktionsnedsættelse*",
      "handicappede",
      "ældre",
      "nyankomne",
      "indvandrere",
      "asylansøgere",
      "børn",
      "unge",
      "pårørende",
      "sundhedspersonale",
      "personer med andet modersmål",
      "digitale færdigheder",
      "digitalt uvante",
      "ansatte",
      "medarbejdere",
    ],
  },
};

/** The locale's own phrases when it has them, and always the English ones. */
function phrasesFor(locale: string): readonly Phrases[] {
  const own = PHRASES[locale];
  return own && locale !== "en" ? [own, PHRASES.en] : [PHRASES.en];
}

// =============================================================================
// Free text: "you answered that" → "you describe that"
// =============================================================================

const DESCRIBE: Readonly<Record<string, ReadonlyArray<[RegExp, string]>>> = {
  sv: [
    [/Ni har svarat att/g, "Ni beskriver att"],
    [/ni har svarat att/g, "ni beskriver att"],
    [/Ni svarade att/g, "Ni beskriver att"],
    [/ni svarade att/g, "ni beskriver att"],
  ],
  en: [
    [/You (?:have )?answered that/g, "You describe that"],
    [/you (?:have )?answered that/g, "you describe that"],
  ],
  no: [
    [/Dere har svart at/g, "Dere beskriver at"],
    [/dere har svart at/g, "dere beskriver at"],
  ],
  da: [
    [/I har svaret,? at/g, "I beskriver, at"],
    [/i har svaret,? at/g, "i beskriver, at"],
  ],
};

function describeIn(text: string, locale: string): string {
  const rules = DESCRIBE[locale] ?? DESCRIBE.en;
  return rules.reduce((out, [from, to]) => out.replace(from, to), text);
}

/**
 * Where a string rests only on free text, the respondents described rather
 * than answered: the attribution phrase is replaced in code. Strings that
 * rest on a chosen option, or on nothing but blank questions, are left as
 * they are (the latter for the grounding check to flag).
 */
export function describeFreeText<T>(
  draft: T,
  submission: AnalysisSubmission | undefined,
  locale: string,
): T {
  if (!submission) return draft;
  const answers = answersOf(submission);
  return mapScopedStrings(draft, answers, (text, _path, scope) => {
    const view = viewScope(scope, answers);
    return view.hasChosen || !view.hasText ? text : describeIn(text, locale);
  });
}

// =============================================================================
// Which question is a sentence about?
// =============================================================================

/**
 * Words that carry no topic: function words, the register's own template
 * words (which every evidence sentence contains) and the domain's generic
 * nouns, which would make every sentence about every question.
 */
const STOPWORDS = new Set(
  "inte eller också samt våra vårt dessa detta denna vilka vilken vilket deras sina sitt från till över under genom mellan efter innan utan några någon något alla allt andra annan annat hela varje finns kunna skulle vara varit blir bland olika delar varför svar svarat svarade besvarat frågan frågor påståendet ställning tagit instämmer avstånd varken helt delvis framgår visar tyder svaren samtidigt flera dessutom därmed sedan redan ännu alltid aldrig kanske främst ganska mycket självskattningen that this these those with from your have been were which what when where there their they them into about also than then does will would should could whether answered answer question statement ikke eller også dere deres dette denne disse hvilke gjennom mellom etter uten noen alle andre hele hver finnes kunne være vært jeres hvilken hvilket gennem nogle nogen noget hvert findes været bliver svart svaret spørsmålet spørgsmålet utsagnet udsagnet".split(
    " ",
  ),
);

/** Six-letter stems too generic in this domain to identify a question. */
const GENERIC_STEMS = new Set([
  "tjänst",
  "organi",
  "använd",
  "myndig",
  "verksa",
]);

/** Stems the form and the reports use for the same thing. */
const SYNONYM_STEMS: Readonly<Record<string, string>> = {
  intres: "gruppe", // intressenter → grupper
  målgru: "gruppe", // målgrupper → grupper
};

/** Lower-cased content words of a text, four letters or more. */
function wordsOf(text: string): string[] {
  const out: string[] = [];
  for (const match of text.toLowerCase().matchAll(/\p{L}+/gu)) {
    const word = match[0];
    if (word.length >= 4 && !STOPWORDS.has(word)) out.push(word);
  }
  return out;
}

/** Lower-cased six-letter stems of the content words of a text. */
function stems(text: string): Set<string> {
  const out = new Set<string>();
  for (const word of wordsOf(text)) {
    const stem = word.slice(0, 6);
    if (GENERIC_STEMS.has(stem)) continue;
    out.add(SYNONYM_STEMS[stem] ?? stem);
  }
  return out;
}

type StateClass = "blank" | "neutral" | "negative" | "positive";

function classOf(state: AnswerState | undefined): StateClass | undefined {
  switch (state) {
    case "not-answered":
    case "skipped":
      return "blank";
    case "neutral":
      return "neutral";
    case "no":
    case "low":
      return "negative";
    case "yes":
    case "high":
    case "choice":
      return "positive";
    default:
      return undefined;
  }
}

/** The best-matching questions for a clause: several when they tie. */
type Match = { readonly ids: readonly string[]; readonly overlap: number };

/**
 * The option question(s) a clause is about: those whose evidence sentence
 * (chosen option plus question text) shares the most content-word stems with
 * it. A stem also counts inside a longer word of the question, since Swedish
 * compounds hide the shared word (återkoppling in användaråterkoppling).
 * Three stems in common always match; two match in a clause of up to eight
 * stems; one matches only in a very short clause, or in an "om X" claim
 * (whether X) of up to six stems, where a single distinctive word names X.
 */
function questionAbout(
  clause: string,
  answers: Answers,
  aboutItself = false,
): Match | undefined {
  const clauseStems = stems(clause);
  if (clauseStems.size === 0) return undefined;
  let best: { ids: string[]; overlap: number; score: number } | undefined;
  for (const [id, state] of answers.states) {
    if (state === "text") continue;
    const source = answers.evidence.get(id) ?? answers.labels.get(id) ?? "";
    const questionStems = stems(source);
    if (questionStems.size === 0) continue;
    const longWords = wordsOf(source).filter((w) => w.length >= 8);
    const overlap = [...clauseStems].filter(
      (stem) =>
        questionStems.has(stem) ||
        (stem.length >= 5 && longWords.some((w) => w.includes(stem))),
    ).length;
    if (overlap === 0) continue;
    const score = overlap / Math.min(clauseStems.size, questionStems.size);
    const accepted =
      overlap >= 3 ||
      (overlap === 2 && clauseStems.size <= 8) ||
      (overlap === 1 &&
        ((clauseStems.size <= 2 && score >= 0.5) ||
          (aboutItself && clauseStems.size <= 6)));
    if (!accepted) continue;
    if (
      !best ||
      overlap > best.overlap ||
      (overlap === best.overlap && score > best.score)
    ) {
      best = { ids: [id], overlap, score };
    } else if (overlap === best.overlap && score === best.score) {
      best.ids.push(id);
    }
  }
  return best ? { ids: best.ids, overlap: best.overlap } : undefined;
}

// =============================================================================
// Sentences and clauses
// =============================================================================

/** Abbreviations whose full stop does not end a sentence. */
const ABBREVIATION =
  /(?:^|[\s(])(?:t\.ex|bl\.a|dvs|etc|e\.g|i\.e|m\.m|osv|f\.eks|f\.ex)$/i;

type Span = { readonly start: number; readonly end: number };

/** The sentences of `text` as spans; a terminator inside a quotation does not end one. */
function sentencesOf(text: string): Span[] {
  const spans: Span[] = [];
  let start = 0;
  // A quoted answer ends in ?” or .” — that closing quote ends the sentence
  // too, when a new sentence follows.
  const terminator = /[.!?](?=\s|$)|[.!?]["”»“](?=\s+\p{Lu}|$)/gu;
  for (
    let match = terminator.exec(text);
    match;
    match = terminator.exec(text)
  ) {
    if (ABBREVIATION.test(text.slice(0, match.index))) continue;
    const end = match.index + match[0].length;
    spans.push({ start, end });
    const rest = text.slice(end);
    start = end + (rest.length - rest.trimStart().length);
    terminator.lastIndex = start;
  }
  if (start < text.length) spans.push({ start, end: text.length });
  return spans;
}

/** Where a consequence or comment is hung on the claim: ", vilket kan …", " – …", "; …". */
const CONSEQUENCE =
  /,?\s+(?:vilket|något som|och detta|detta kan|which|something that|hvilket|noe som)(?!\p{L})|\s+[–—]\s+|;/iu;

/**
 * Where a claim names a second question: always at "eller" (alternatives are
 * separate claims), and at "och" only before a question word, since "och"
 * also joins the parts of one question ("meddelanden och kommunikation").
 */
const COMPOUND =
  /,?\s+(?:eller|or)\s+|,?\s+(?:och|samt|and)\s+(?=(?:om|hur|vem|vad|vilka|när|var|det finns|ni|era|er|whether|how|who|what)(?!\p{L}))/iu;

/** " – exempelvis X eller Y – " inside a claim: an aside, not the claim. */
const ASIDE = /\s+[–—]\s+[^–—]*?\s+[–—]\s+/gu;

/** A sentence that draws the consequence of the one before it. */
const CONSEQUENCE_OPENER =
  /^(?:Detta|Det här|Vilket|Något som|Därmed|Det kan göra det|Det kan i sin tur|This|Which)(?!\p{L})/u;

/** "Whether X": the claim is about X itself, not about an aspect of it. */
const ABOUT_ITSELF = /^(?:om|whether|hvorvidt)(?!\p{L})/iu;

/**
 * The claim's own words: what follows the marker, asides removed, up to any
 * consequence — as one clause, and split at a second question, since
 * "om X eller om Y" names two questions but "mäter eller analyserar X" one.
 */
function claimParts(
  sentence: string,
  markerEnd: number,
): { readonly clause: string; readonly parts: readonly string[] } {
  const clause = (
    sentence.slice(markerEnd).replace(ASIDE, " ").split(CONSEQUENCE)[0] ?? ""
  ).trim();
  const parts = clause
    .split(COMPOUND)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return { clause, parts };
}

// =============================================================================
// The consistency rule
// =============================================================================

type Claim = {
  /** The answer state the sentence claims, or "unasked" for "the form does not ask". */
  readonly cls: StateClass | "unasked";
  readonly term: string;
  /** Index just past the marker, where the claim's own words begin. */
  readonly markerEnd: number;
};

/** The answer state a sentence claims, from the words it uses. */
function claimOf(
  sentence: string,
  phrases: readonly Phrases[],
): Claim | undefined {
  for (const p of phrases) if (p.quotedAnswer.test(sentence)) return undefined;
  const first = (regex: RegExp) =>
    sentence.match(new RegExp(regex.source, "iu"));
  for (const p of phrases) {
    const m = first(p.unasked);
    if (m) {
      return {
        cls: "unasked",
        term: m[0],
        markerEnd: (m.index ?? 0) + m[0].length,
      };
    }
  }
  for (const p of phrases) {
    const m = first(p.notShown);
    if (m) {
      return {
        cls: "blank",
        term: m[0],
        markerEnd: (m.index ?? 0) + m[0].length,
      };
    }
  }
  for (const p of phrases) {
    const m = first(p.neutralMarker);
    if (m) return { cls: "neutral", term: m[0], markerEnd: 0 };
  }
  for (const p of phrases) {
    const m = first(p.negation);
    if (m) return { cls: "negative", term: m[0], markerEnd: 0 };
  }
  for (const p of phrases) {
    const m = sentence.match(new RegExp(p.attributionClause.source, "u"));
    if (!m) continue;
    const term = first(p.attribution)?.[0] ?? m[0];
    return { cls: "positive", term, markerEnd: (m.index ?? 0) + m[0].length };
  }
  return undefined;
}

type Misreport = {
  readonly span: Span;
  readonly term: string;
  readonly ids: readonly string[];
  /** The answers' own sentences, which replace the misreport. */
  readonly fixes: readonly string[];
};

/**
 * Which question(s) a claim's words are about, judged against the claim: a
 * clear single match; or a tie whose members all disagree with the claim,
 * resolved in favour of the string's own questions (`prefer`). A tie with a
 * member that agrees is ambiguous and matches nothing.
 */
function disagreeingQuestions(
  claim: Claim,
  clause: string,
  answers: Answers,
  prefer: ReadonlySet<string>,
): string[] {
  const aboutItself = ABOUT_ITSELF.test(clause);
  const about = questionAbout(clause, answers, aboutItself);
  if (!about) return [];
  if (
    (claim.cls === "blank" || claim.cls === "unasked") &&
    !aboutItself &&
    about.overlap < 2
  ) {
    return [];
  }
  const disagrees = (id: string) => {
    const actual = classOf(answers.states.get(id));
    return claim.cls === "unasked"
      ? true
      : actual !== undefined && actual !== claim.cls;
  };
  if (about.ids.length === 1)
    return disagrees(about.ids[0]) ? [about.ids[0]] : [];
  if (!about.ids.every(disagrees)) return [];
  const preferred = about.ids.find((id) => prefer.has(id));
  return [preferred ?? about.ids[0]];
}

/**
 * The sentences of `text` whose claimed answer state disagrees with the
 * answer(s) they are about.
 */
function misreports(
  text: string,
  answers: Answers,
  phrases: readonly Phrases[],
  prefer: ReadonlySet<string>,
): Misreport[] {
  const found: Misreport[] = [];
  for (const span of sentencesOf(text)) {
    const sentence = text.slice(span.start, span.end);
    const claim = claimOf(sentence, phrases);
    if (!claim) continue;
    const { clause, parts } = claimParts(sentence, claim.markerEnd);
    const ids: string[] = [];
    for (const candidate of [...parts, clause]) {
      for (const id of disagreeingQuestions(
        claim,
        candidate,
        answers,
        prefer,
      )) {
        if (!ids.includes(id)) ids.push(id);
      }
    }
    const fixes = ids.flatMap((id) => {
      const fix = answers.evidence.get(id);
      return fix ? [fix] : [];
    });
    if (fixes.length > 0) found.push({ span, term: claim.term, ids, fixes });
  }
  return found;
}

/** The questions a sentence is about, whatever it claims. */
function questionsOf(
  sentence: string,
  answers: Answers,
  markerEnd: number,
): string[] {
  const { clause, parts } = claimParts(sentence, markerEnd);
  const ids: string[] = [];
  for (const candidate of [...parts, clause]) {
    const about = questionAbout(
      candidate,
      answers,
      ABOUT_ITSELF.test(candidate),
    );
    for (const id of about?.ids ?? []) if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** True when some other sentence of `text` already reports question `id` in its actual state. */
function alreadyReported(
  text: string,
  id: string,
  except: Span,
  answers: Answers,
  phrases: readonly Phrases[],
): boolean {
  const fix = answers.evidence.get(id);
  if (fix && text.includes(fix)) return true;
  const actual = classOf(answers.states.get(id));
  for (const span of sentencesOf(text)) {
    if (span.start === except.start) continue;
    const sentence = text.slice(span.start, span.end);
    const claim = claimOf(sentence, phrases);
    if (!claim || claim.cls !== actual) continue;
    if (questionsOf(sentence, answers, claim.markerEnd).includes(id))
      return true;
  }
  return false;
}

/** The attribution clauses of `text` whose sentence is about no question at all. */
function unmatchedAttributions(
  text: string,
  answers: Answers,
  phrases: readonly Phrases[],
): RegExpMatchArray[] {
  const spans = sentencesOf(text);
  const out: RegExpMatchArray[] = [];
  for (const { attributionClause } of phrases) {
    for (const match of text.matchAll(attributionClause)) {
      const at = match.index ?? 0;
      const span = spans.find((s) => at >= s.start && at < s.end);
      const sentence = span ? text.slice(span.start, span.end) : text;
      if (phrases.some((p) => p.quotedAnswer.test(sentence))) continue;
      const markerEnd = at - (span?.start ?? 0) + match[0].length;
      if (questionsOf(sentence, answers, markerEnd).length === 0)
        out.push(match);
    }
  }
  return out.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

/** "You answered that <synthesis>" → "Your answers suggest that <synthesis>", for clauses about no question. */
function openFromAnswers(
  text: string,
  answers: Answers,
  phrases: readonly Phrases[],
  locale: string,
): string {
  const [upper, lower] = (PHRASES[locale] ?? PHRASES.en).answersSuggest;
  let out = text;
  for (const match of unmatchedAttributions(text, answers, phrases).reverse()) {
    const at = match.index ?? 0;
    const replacement = /^\p{Lu}/u.test(match[0]) ? upper : lower;
    out = `${out.slice(0, at)}${replacement}${out.slice(at + match[0].length)}`;
  }
  return out;
}

/**
 * "The self-assessment does not ask about X" that survived the consistency
 * rule is about no question the form has — so it is the report's own
 * observation about what the answers do not show, and gets that wording.
 */
function asNotShown(text: string, locale: string): string {
  const own = PHRASES[locale] ?? PHRASES.en;
  const [upper, lower] = own.notShownPhrase;
  return text.replace(new RegExp(own.unasked.source, "giu"), (match) =>
    /^\p{Lu}/u.test(match) ? upper : lower,
  );
}

/** True when some attribution clause of `text` is about a question with a chosen answer. */
function reportsAChosenAnswer(
  text: string,
  answers: Answers,
  phrases: readonly Phrases[],
): boolean {
  const spans = sentencesOf(text);
  for (const { attributionClause } of phrases) {
    for (const match of text.matchAll(attributionClause)) {
      const at = match.index ?? 0;
      const span = spans.find((s) => at >= s.start && at < s.end);
      const sentence = span ? text.slice(span.start, span.end) : text;
      const markerEnd = at - (span?.start ?? 0) + match[0].length;
      for (const id of questionsOf(sentence, answers, markerEnd)) {
        if (CHOSEN.has(answers.states.get(id) as AnswerState)) return true;
      }
    }
  }
  return false;
}

/**
 * `text` with `span` replaced by `sentences` joined. A full stop follows a
 * sentence unless it already ends in a quoted terminator (”…?” or ”….”),
 * where Swedish typography wants none. An empty replacement deletes the
 * sentence and the space after it.
 */
function replaceSpan(
  text: string,
  span: Span,
  sentences: readonly string[],
): string {
  const before = text.slice(0, span.start);
  const after = text.slice(span.end);
  if (sentences.length === 0) {
    return `${before}${after.trimStart()}`.trimEnd();
  }
  const joined = sentences
    .map((s) => (/[.!?]["”»“]$/.test(s) ? s : `${s}.`))
    .join(" ");
  return `${before}${joined}${after}`;
}

/** `text` without the consequence sentence that starts at `at`, if one does. */
function dropConsequenceAt(text: string, at: number): string {
  const span = sentencesOf(text).find((s) => s.start === at);
  if (!span) return text;
  const sentence = text.slice(span.start, span.end);
  return CONSEQUENCE_OPENER.test(sentence) ? replaceSpan(text, span, []) : text;
}

/**
 * A blank question cannot make anything harder: where a sentence says the
 * answers do not show something and then draws a consequence from it
 * ("…, vilket kan göra det svårare att …"), the consequence goes and the
 * observation stays. Code-written quotes are left alone (`claimOf` returns
 * nothing for them).
 */
function cutBlankConsequence(
  text: string,
  phrases: readonly Phrases[],
): string {
  let out = text;
  for (const span of [...sentencesOf(out)].reverse()) {
    const sentence = out.slice(span.start, span.end);
    const claim = claimOf(sentence, phrases);
    if (!claim) continue;
    const from = Math.max(claim.markerEnd, sentence.lastIndexOf("\u201d") + 1);
    const at = sentence.slice(from).search(CONSEQUENCE);
    if (at < 0) continue;
    // A blank claim carries no consequence at all; any other claim keeps its
    // consequence unless the consequence itself says something is missing
    // ("\u2026, vilket kan inneb\u00e4ra att arbetet \u00e4nnu inte \u00e4r f\u00f6rankrat").
    if (claim.cls !== "blank" && !ABSENCE.test(sentence.slice(from + at)))
      continue;
    const kept = sentence
      .slice(0, from + at)
      .trimEnd()
      .replace(/[,;]$/, "");
    if (kept.length === 0) continue;
    out = replaceSpan(out, span, [kept]);
  }
  return out;
}

/**
 * The shapes that say a thing is not there — as opposed to a hedge
 * ("osäkerheter kring …"), a question ("hur säkerställer ni att ingen lämnas
 * utanför?") or a statement about the evidence ("självskattningen kan inte
 * visa …"), which are the register the client asked for. Only these are
 * checked against the answers as asserted absences.
 */
const ABSENCE =
  /(?<!\p{L})(?:ännu inte|inte längre|verkar inte|förefaller inte|inte finns|finns inte|inte förekommer|inte tillämpas|inte stannar|inte är (?:förankrad\p{L}*|systematisk\p{L}*|formaliserad\p{L}*|integrerad\p{L}*|likvärdig\p{L}*|tillräcklig\p{L}*|en del|lika)|är (?:osäkert|oklart|otydligt)(?!\p{L})|avsaknad\p{L}*|utan(?!\p{L})|om \p{L}[^.!?]{0,60}? inte(?!\p{L}))/iu;

/** A sentence that asks rather than claims: the client's own register for what is open. */
const OPEN_SENTENCE =
  /(?:värt att diskutera|är (?:därmed )?en öppen fråga|vad som saknas är)/iu;

/**
 * "Ni har svarat varken instämmer eller tar avstånd på frågan om …": the
 * model reports the option label as if it were the clause. Swedish wants the
 * clause; code supplies it. The quoted form code writes itself
 * ("Ni har svarat ”Varken instämmer …”") has the quotation marks and is not
 * matched.
 */
const INDIRECT_OPTION: Readonly<Record<string, readonly [RegExp, string]>> = {
  sv: [
    /(?<!\p{L})[Nn]i har svarat (varken instämmer|vet inte)(?!\p{L})/gu,
    "Ni har svarat att ni $1",
  ],
};

function repairIndirectOption(text: string, locale: string): string {
  const rule = INDIRECT_OPTION[locale];
  if (!rule) return text;
  const [pattern, replacement] = rule;
  return text.replace(pattern, replacement);
}

/** Answer states that are an agreement, for the strength/uncertainty check. */
const POSITIVE = new Set<AnswerState>(["yes", "high"]);

/**
 * "Ni har svarat att <someone other than ni> varken instämmer eller tar
 * avstånd": the neutral position was the respondents', not the role the
 * statement is about.
 */
const NEUTRAL_GIVEN_AWAY =
  /[Nn]i har svarat att (?!ni(?!\p{L}))[^.!?]{0,80}?(?:varken instämmer|vet inte)(?!\p{L})/gu;

/**
 * A sentence that stops on a function word never finished: the writer or a
 * rewrite cut it ("…, eller om det är."). Shipping it is worse than losing
 * it, so it goes — unless it is all its text has.
 */
const TRUNCATED =
  /(?<!\p{L})(?:är|var|om|att|och|eller|som|för|med|av|till|från|i|en|ett|den|det|de|kan|ska|skulle|inte|på|vid|utan|hur|vem|vilka)[.!?]$/iu;

/**
 * A sentence that opens by pointing back ("Detta kan …", "Det kan också göra
 * det svårare …") and has nothing to point back to, because the sentence it
 * referred to was removed. Only the opener is checked; the sentence may still
 * carry its own subject later on.
 */
const BACK_REFERENCE =
  /^(?:Detta|Det här|Vilket|Något som|Därmed|Det kan (?:också |i sin tur |därför )?(?:göra|innebära|leda|påverka|betyda)|Samtidigt (?:framgår|kan)|This|Which)(?!\p{L})/u;

/**
 * `text` without sentences that cannot stand on their own: one cut off
 * mid-clause, and one that refers back to a sentence code removed. Never
 * empties the text.
 */
function dropBrokenSentences(text: string, removedFirst: boolean): string {
  let out = text;
  for (let pass = 0; pass < 4; pass++) {
    const spans = sentencesOf(out);
    if (spans.length <= 1) return out;
    const broken = spans.find((span, index) => {
      const sentence = out.slice(span.start, span.end).trim();
      if (TRUNCATED.test(sentence)) return true;
      // A back-reference is dangling only where it opens the text, and only
      // when code removed what came before it.
      return index === 0 && removedFirst && BACK_REFERENCE.test(sentence);
    });
    if (!broken) return out;
    out = replaceSpan(out, broken, []);
  }
  return out;
}

/** Discussion point titles are questions; code never rewrites them. */
const isTitle = (path: string) => path === "title" || path.endsWith(".title");

/** A title that opens with a question word asks something new, not the question itself. */
const OPEN_QUESTION =
  /^(?:vad|hur|vem|vilka|vilken|vilket|när|var|varför|på vilket sätt|what|how|who|which|why|when|where|hva|hvordan|hvem|hvilke|hvorfor|hvad)(?!\p{L})/iu;

/**
 * Advice inside a discussion point, whole sentences of it: "Att göra X kan
 * …", "En sådan X skulle kunna …", "Utan X kan …". The client asked for open
 * questions without measures, so these sentences go — unless they are all
 * the text has. Any sentence that opens with "utan" says what the
 * organisation does not have, which the answers rarely establish; the
 * question it belongs to is kept, the aphorism is not.
 */
const ADVICE_SENTENCE =
  /^(?:Att \p{L}+[^.!?]{0,80}? (?:kan|skulle kunna|bör|krävs)(?!\p{L})|En sådan\p{L}*(?!\p{L})|Utan(?!\p{L}))/u;

function pruneAdvice(text: string): string {
  const spans = sentencesOf(text);
  const advice = spans.filter((span) =>
    ADVICE_SENTENCE.test(text.slice(span.start, span.end)),
  );
  if (advice.length === 0 || advice.length === spans.length) return text;
  let out = text;
  for (const span of [...advice].reverse()) out = replaceSpan(out, span, []);
  return out;
}

/**
 * What code can settle without a model: free-text attribution rephrased;
 * every sentence whose claimed answer state disagrees with the answer(s) it
 * is about replaced by those answers' own sentences — or deleted, when a
 * quote would not belong there, would duplicate what the text already says,
 * or would be the second quote in the text; the consequence drawn from a
 * misreport goes with it; attributions about no question at all are opened
 * from the answers; advice sentences are pruned. Titles are left to the
 * repair. Applied before the repair, and again after it, since a rewrite can
 * reintroduce any of these.
 */
export function groundDraft<T>(
  draft: T,
  submission: AnalysisSubmission | undefined,
  locale: string,
): T {
  if (!submission) return draft;
  const answers = answersOf(submission);
  const phrases = phrasesFor(locale);
  const allIds = new Set(answers.states.keys());
  return mapScopedStrings(draft, answers, (text, path, scope) => {
    if (isTitle(path)) return text;
    const view = viewScope(scope, answers);
    let out = text;
    if (
      !view.hasChosen &&
      view.hasText &&
      !reportsAChosenAnswer(out, answers, phrases)
    ) {
      out = describeIn(out, locale);
    }
    const inScope = new Set(scope.length === allIds.size ? allIds : scope);
    let quoted = sentencesOf(out).filter((span) =>
      phrases.some((p) => p.quotedAnswer.test(out.slice(span.start, span.end))),
    ).length;
    for (let round = 0; round < 8; round++) {
      const [first] = misreports(out, answers, phrases, inScope);
      if (!first) break;
      const belongs = first.ids.every((id) => inScope.has(id));
      const fresh =
        belongs && quoted === 0
          ? first.ids
              .flatMap((id, i) =>
                alreadyReported(out, id, first.span, answers, phrases)
                  ? []
                  : [first.fixes[i] ?? ""],
              )
              .filter((fix) => fix.length > 0)
          : [];
      if (fresh.length > 0) quoted++;
      const replaced = replaceSpan(out, first.span, fresh);
      // The sentence that followed the misreport drew its consequence.
      const resume =
        fresh.length > 0
          ? first.span.start + fresh.join(" ").length + 1
          : first.span.start;
      out = dropConsequenceAt(replaced, Math.min(resume, replaced.length));
    }
    out = openFromAnswers(asNotShown(out, locale), answers, phrases, locale);
    out = cutBlankConsequence(repairIndirectOption(out, locale), phrases);
    if (locale === "sv") out = pruneAdvice(out);
    out = dropBrokenSentences(out, out !== text);
    // What code removes must not leave the reader an empty bullet: a text
    // emptied by the rules above falls back to the answers it rests on,
    // which are true by construction, and the check still reports it so the
    // repair can write something better.
    if (out.trim().length === 0 && text.trim().length > 0) {
      const own =
        scope.length === allIds.size
          ? []
          : scope.flatMap((id) => {
              const fix = answers.evidence.get(id);
              return fix ? [fix] : [];
            });
      out = own.length > 0 ? own.slice(0, 2).join(" ") : text;
    }
    return out;
  });
}

/**
 * The sentences of `text` that assert an absence no answer establishes.
 * Shared by the check (which reports them for the repair) and the prune
 * (which removes what the repair could not fix).
 */
function unfoundedAbsences(
  text: string,
  answers: Answers,
  phrases: readonly Phrases[],
): Span[] {
  const out: Span[] = [];
  for (const span of sentencesOf(text)) {
    const sentence = text.slice(span.start, span.end);
    if (sentence.trimEnd().endsWith("?")) continue;
    const claim = claimOf(sentence, phrases);
    if (claim?.cls !== "negative") continue;
    if (OPEN_SENTENCE.test(sentence)) continue;
    const at = sentence.search(ABSENCE);
    if (at < 0) continue;
    const boundary = sentence.search(CONSEQUENCE);
    if (boundary >= 0 && at > boundary) continue;
    if (questionsOf(sentence, answers, 0).length > 0) continue;
    out.push(span);
  }
  return out;
}

/**
 * The last transform, after the repair has had its one attempt: a sentence
 * that still asserts an absence the answers do not establish is removed,
 * unless it is all its text has (an empty bullet is worse than a flagged
 * sentence, and the check still reports it). Titles are never touched.
 */
export function pruneUnfounded<T>(
  draft: T,
  submission: AnalysisSubmission | undefined,
  locale: string,
): T {
  if (!submission) return draft;
  const answers = answersOf(submission);
  const phrases = phrasesFor(locale);
  return mapScopedStrings(draft, answers, (text, path) => {
    if (isTitle(path)) return text;
    const spans = sentencesOf(text);
    const hits = unfoundedAbsences(text, answers, phrases);
    if (hits.length === 0 || hits.length === spans.length) return text;
    let out = text;
    for (const span of [...hits].reverse()) out = replaceSpan(out, span, []);
    return dropBrokenSentences(out, true);
  });
}

// =============================================================================
// Grounding check
// =============================================================================

/**
 * Reports what `groundDraft` would change, plus what it cannot settle: an
 * attribution about no question in a string that rests on no chosen answer,
 * misreports in titles, a title that simply re-asks an answered question,
 * and groups the respondents never named. Returns nothing without a
 * submission. Each finding's `note` names the answers so the repair can
 * report them as given; a misreport also carries the `fix` code would apply.
 */
export function checkGrounding(
  draft: unknown,
  submission: AnalysisSubmission | undefined,
  locale: string,
): LintFinding[] {
  if (!submission) return [];
  const answers = answersOf(submission);
  const phrases = phrasesFor(locale);
  const findings: LintFinding[] = [];
  const allIds = new Set(answers.states.keys());

  const haystack = submission.sections.map((s) => s.text).join("\n");
  const groupTerms = phrases
    .flatMap((p) => p.groups)
    .filter((term) => !termRegex(term).test(haystack));

  mapScopedStrings(draft, answers, (text, path, scope) => {
    // Stored summary items are plain strings: their citations were checked
    // while they still carried basedOn, before finalizeSummary.
    if (/key(?:Strengths|Gaps)\[\d+\]$/.test(path)) return text;
    const view = viewScope(scope, answers);
    const prefer = new Set(scope.length === allIds.size ? allIds : scope);

    for (const term of groupTerms) {
      for (const match of text.matchAll(termRegex(term))) {
        findings.push({
          category: "grounding",
          term: displayTerm(term),
          excerpt: excerptAround(text, match.index ?? 0, match[0].length),
          path,
          note: "the respondents never mention this group; use their own words for who the service is for (see the context answers)",
        });
      }
    }

    // "Ni har svarat att ägaren av användarresan varken instämmer eller tar
    // avstånd …": the respondents took the neutral position, not the person
    // or role the sentence names.
    for (const match of text.matchAll(NEUTRAL_GIVEN_AWAY)) {
      findings.push({
        category: "grounding",
        term: "neutral answer given to someone else",
        excerpt: excerptAround(text, match.index ?? 0, match[0].length),
        path,
        note: 'the respondents neither agreed nor disagreed; say so of them ("Ni har svarat att ni varken instämmer eller tar avstånd på …"), never of the role the statement is about',
      });
    }

    // An uncertainty that rests only on answers the respondents agreed to,
    // and says nothing about what those answers leave open, is a strength
    // filed in the wrong list — the reader sees it under both headings.
    if (/^assessmentSummary\.keyGaps\[\d+\]\.text$/.test(path)) {
      const cited = scope.filter((id) => answers.states.has(id));
      const positive = cited.filter((id) =>
        POSITIVE.has(answers.states.get(id) as AnswerState),
      );
      const opensSomething =
        phrases.some((phrase) => phrase.notShown.test(text)) ||
        /(?<!\p{L})(?:men|samtidigt|öppen fråga|vilka|vilket|hur|om)(?!\p{L})/iu.test(
          text,
        );
      if (
        cited.length > 0 &&
        positive.length === cited.length &&
        !opensSomething
      ) {
        findings.push({
          category: "grounding",
          term: "agreement as uncertainty",
          excerpt: text,
          path,
          note: `this rests only on answers the respondents agreed to (${positive.join("; ")}); say what those answers leave open, or make it rest on a blank, neutral or negative answer`,
        });
      }
    }

    // A discussion point whose body is nothing but quoted answers gives the
    // reader a line and nothing back: the observations above it already
    // quote every answer of the principle.
    if (/\.description$/.test(path) && text.trim().length > 0) {
      const spans = sentencesOf(text);
      const quotes = spans.filter((span) =>
        phrases.some((phrase) =>
          phrase.quotedAnswer.test(text.slice(span.start, span.end)),
        ),
      );
      if (spans.length > 0 && quotes.length === spans.length) {
        findings.push({
          category: "grounding",
          term: "quoted answer only",
          excerpt: text,
          path,
          note: "this point only repeats an answer the observations already quote; say in two or three sentences what that answer leaves open, without repeating it",
        });
      }
    }

    // A title that opens with a question word is a question, not a claim: a
    // negation inside it ("för att användarna inte ska behöva …") reports
    // nothing.
    const hits =
      isTitle(path) && OPEN_QUESTION.test(text)
        ? []
        : misreports(text, answers, phrases, prefer);

    // A title with no misreport of its own may still simply re-ask a question
    // the respondents answered ("Har ni …?"); an open question ("Vad skulle
    // krävas för att …?") built on an answered statement is fine.
    if (isTitle(path) && hits.length === 0 && !OPEN_QUESTION.test(text)) {
      const about = questionAbout(text, answers);
      const id = about?.ids.length === 1 ? about.ids[0] : undefined;
      const source = id ? stems(answers.evidence.get(id) ?? "") : null;
      if (
        about &&
        id &&
        source &&
        about.overlap >= 3 &&
        about.overlap >= 0.75 * Math.min(stems(text).size, source.size) &&
        CHOSEN.has(answers.states.get(id) as AnswerState)
      ) {
        findings.push({
          category: "grounding",
          term: "answered question as title",
          excerpt: text,
          path,
          note: `this title asks a question the respondents answered (${id}: ${answers.states.get(id) ?? "unknown"} — ${answers.evidence.get(id) ?? ""}); ask what that answer leaves open instead`,
        });
      }
    }

    for (const hit of hits) {
      const answered = hit.ids
        .map((id) => `${id}: ${answers.states.get(id) ?? "unknown"}`)
        .join("; ");
      findings.push({
        category: "grounding",
        term: hit.term,
        excerpt: excerptAround(
          text,
          hit.span.start,
          hit.span.end - hit.span.start,
        ),
        path,
        note: `this sentence claims an answer state that disagrees with the answer it is about (${answered} — ${hit.fixes.join(" ")}); report that answer as given${isTitle(path) ? ", as a question" : ""}`,
        fix: hit.fixes.join(" "),
      });
    }

    // A sentence that says something is missing, about no question at all:
    // "Utan en tydlig ägare …", "Ägandet verkar inte vara förankrat …". The
    // answers can leave a thing open; they cannot establish its absence. A
    // negation inside the consequence of a reported answer ("…, vilket kan
    // innebära att behov inte förbises") claims nothing about the answers.
    if (!isTitle(path)) {
      const reported = new Set(hits.map((hit) => hit.span.start));
      for (const span of unfoundedAbsences(text, answers, phrases)) {
        if (reported.has(span.start)) continue;
        findings.push({
          category: "grounding",
          term: "unfounded absence",
          excerpt: excerptAround(text, span.start, span.end - span.start),
          path,
          note: "this sentence says something is missing, and no answer says so; write what the answers leave open instead, or drop the sentence",
        });
      }
    }

    if (!view.hasChosen) {
      for (const match of unmatchedAttributions(text, answers, phrases)) {
        const term = phrases
          .map((p) => match[0].match(new RegExp(p.attribution.source, "iu")))
          .find((m) => m)?.[0];
        findings.push({
          category: "grounding",
          term: term ?? match[0],
          excerpt: excerptAround(text, match.index ?? 0, match[0].length),
          path,
          note: `none of the questions this rests on has a chosen answer (${view.described}); free text is the respondents' own description ("Ni beskriver …"), a blank question is not shown`,
        });
      }
    }
    return text;
  });

  return findings;
}
