/**
 * Register rules for the HCG analysis report — the single source of truth for
 * how the report is allowed to speak.
 *
 * The analysis system prompt is built from this module and the tone eval
 * lints generated reports against it, so a change here moves both at once.
 * The prose rules and word lists mirror docs/ANALYSIS-LANGUAGE-GUIDE.md,
 * which is the version shared with the client.
 *
 * Origin: Digg/Digdir ticket "Ton och språk i analysdelen" (2026-09-02) and
 * the earlier language feedback logged in FEEDBACK.md (E16, E17, N1, HCG-038).
 *
 * No `server-only` import: the lint runs in unit tests and evals.
 */

// =============================================================================
// Types
// =============================================================================

export type LintCategory =
  | "evaluative"
  | "imperative"
  | "subject"
  | "jargon"
  | "id-leak"
  /** Set by analysis-review.ts: the string claims something the answers do not support. */
  | "grounding"
  /** Set by analysis-review.ts: supported, but it breaks a writing rule the word lists cannot see. */
  | "review";

export type LintFinding = {
  readonly category: LintCategory;
  /** The banned term as listed (inflection stripped), or the matched opener. */
  readonly term: string;
  /** Up to ~80 characters around the hit. */
  readonly excerpt: string;
  /** Dotted path within the report, set by `lintReport`. */
  readonly path?: string;
  /** What the rewrite has to respect, when the term alone does not say it. */
  readonly note?: string;
};

/**
 * Word lists for one language. Terms in `evaluative` and `jargon` are matched
 * case-insensitively between letter boundaries; a trailing `*` on a word lets
 * it inflect (`kritisk*` matches "kritiskt", "kritiska"). `imperatives` are
 * matched case-sensitively at the start of a sentence. `subjects` are regex
 * sources for third-person openers.
 */
type WordList = {
  readonly language: string;
  readonly evaluative: readonly string[];
  readonly imperatives: readonly string[];
  readonly subjects: readonly string[];
  readonly jargon: readonly string[];
  readonly openers: readonly string[];
  /** The most-violated words paired with what to write instead. */
  readonly substitutions: ReadonlyArray<{
    readonly avoid: string;
    readonly use: string;
  }>;
};

// =============================================================================
// Word lists
// =============================================================================

const EN: WordList = {
  language: "English",
  evaluative: [
    "significant*",
    "substantial*",
    "critical*",
    "strong",
    "robust*",
    "solid*",
    "excellent*",
    "excels",
    "exemplary",
    "impressive",
    "best practice*",
    "demonstrates",
    "lacks",
    "lacking",
    "insufficient*",
    "mature",
    "advanced",
    "extraordinary",
    "come a long way",
    "well-established",
  ],
  imperatives: [
    "Ensure",
    "Establish",
    "Appoint",
    "Implement",
    "Develop",
    "Create",
    "Strengthen",
    "Introduce",
    "Define",
    "Assign",
    "Adopt",
    "Formalise",
    "Formalize",
    "Consider",
  ],
  subjects: [
    "The (?:organisation|organization|assessment|analysis|report) (?:shows|demonstrates|has|is|exhibits|indicates)",
  ],
  // The observations quote every answer in this form; the prose interprets.
  jargon: ["you answered", "you have answered", "you stated"],
  openers: [
    "Your answers suggest that",
    "Your self-assessment indicates that",
    "Your answers do not show whether",
    "It may be worth discussing",
  ],
  substitutions: [
    {
      avoid: "lacks / is missing / insufficient",
      use: "your answers do not show",
    },
    { avoid: "critical / significant / strong", use: "drop the intensifier" },
    {
      avoid: "best practice / established practice",
      use: "occurs, according to your answers",
    },
    {
      avoid: "Ensure / Establish / Consider … (an instruction)",
      use: "a question: Who in your organisation …? How would you …?",
    },
  ],
};

const SV: WordList = {
  language: "Swedish",
  evaluative: [
    "betydande",
    "avsevärd*",
    "omfattande",
    "kritisk*",
    "stark*",
    "god praxis",
    "etablerad* praxis",
    "bristande",
    "otillräcklig*",
    "det saknas",
    "saknas information*",
    "saknas svar",
    "saknas uppgift*",
    "ni saknar",
    "lovande",
    "svag*",
    "solid*",
    "robust*",
    "excellent*",
    "avancerad*",
    "kommit långt",
    "väl integrerad*",
    "goda exempel",
    "god grund",
    "avgörande",
    "mest utsatta",
    "tvingas",
    "human-centrisk*",
    "mänskligt centrerad*",
    "human-centrerad*",
    "enligt era svar kan",
    "kommit en bit på väg",
    "hög grad",
    "goda förutsättningar",
    "har etablerat",
    "trots att",
    "prioriteras inte",
    "inte prioriteras",
    "väl etablerad*",
    "stor betydelse",
    "vara centralt",
    "är centralt",
    "centralt för",
    "centralt att",
    "särskilt viktig*",
    "en styrka",
    "hög ambition*",
    "positivt",
    "är en förutsättning",
  ],
  imperatives: [
    "Säkerställ",
    "Inför",
    "Utse",
    "Utveckla",
    "Etablera",
    "Implementera",
    "Skapa",
    "Stärk",
    "Systematisera",
    "Genomför",
    "Ta fram",
    "Se till",
    "Definiera",
    "Tydliggör",
    "Prioritera",
    "Överväg",
    // A sentence that opens with "Vilket" is a fragment: the consequence has
    // been cut loose from the answer it rested on.
    "Vilket",
  ],
  subjects: [
    "(?:Organisationen|Bedömningen|Analysen|Rapporten) (?:visar|har|är|uppvisar|demonstrerar|tyder)",
    // Advice dressed as an observation: "Att göra X kan/skulle kunna …",
    // "En sådan funktion behöver inte vara …".
    "Att \\p{L}+[^.!?]{0,80}? (?:kan|skulle kunna|bör|krävs)(?!\\p{L})",
    "En sådan\\p{L}* [^.!?]{0,80}? (?:kan|skulle kunna|bör|behöver|krävs)(?!\\p{L})",
    // Third-person advice: "Organisationen skulle kunna utforska …".
    "(?:Organisationen|Myndigheten|Verksamheten) (?:skulle kunna|kan|bör|behöver)(?!\\p{L})",
  ],
  jargon: [
    // The observations quote every answer in this form; the prose interprets.
    "ni har svarat",
    "ni svarade",
    "approach",
    "ansats*",
    "institutionaliser*",
    "skala* upp",
    "best practice",
    "hur kan ni säkerställa",
    "mellan stolarna",
    "eftertanke",
    "adressera*",
    "till exempel genom",
    "påbörjat ett arbete",
    "påbörjat ett systematiskt arbete",
    "påbörjat ett strukturerat arbete",
    "ni kan vilja",
    "ni tar avstånd från att",
    "avstår från att",
    "era svar visar att ni har",
    "blir slutsatsen",
    "utan en sådan*",
    "utan ett sådant",
    "utan sådana",
    "skulle kunna ge",
    "behov har identifierats",
    "har identifierats eller",
    "vägs in i utformningen",
    "vägts in i utformningen",
    "behöver det finnas",
    "behöver finnas",
    "kan exempelvis",
    "självskattningen frågar inte",
    "självskattningen täcker inte",
    "deadlines",
    "krävs att",
    "det kan handla om att",
    "ett steg mot",
  ],
  openers: [
    "Era svar tyder på att",
    "Er självskattning visar att",
    "Det framgår inte av era svar om",
    "Det kan vara värt att diskutera",
  ],
  substitutions: [
    {
      avoid: "det saknas / saknas information",
      use: "det framgår inte av era svar",
    },
    {
      avoid: "ni har svarat att …",
      use: 'vad svaret tyder på ("Era svar tyder på att …") eller vad det lämnar öppet — observationerna citerar redan svaret',
    },
    {
      avoid: "kritisk / centralt / särskilt viktigt",
      use: "stryk ordet — säg vad som står på spel i stället",
    },
    { avoid: "institutionalisera", use: "bli en del av ordinarie verksamhet" },
    {
      avoid: "skala upp",
      use: "använda arbetssättet i fler delar av verksamheten",
    },
    {
      avoid: "Hur kan ni säkerställa att …?",
      use: "Vem hos er …? / Hur ser ni på …? / Vad skulle krävas för att …?",
    },
    { avoid: "funktionsnedsatta", use: "personer med funktionsnedsättning" },
    {
      avoid: "Era svar visar att ni har …",
      use: "Era svar tyder på att … — eller vad svaret lämnar öppet",
    },
    {
      avoid:
        "Ni har inte svarat på … / Självskattningen frågar inte om … (about something the form never asked)",
      use: "utelämna det — skriv inget om ämnen formuläret inte frågar om",
    },
    {
      avoid: "till exempel genom att … (a measure inside a discussion point)",
      use: "leave the question open",
    },
    { avoid: "Ni kan vilja diskutera", use: "Det kan vara värt att diskutera" },
    {
      avoid: "ni tar avstånd från att … / ni avstår från att …",
      use: "ni har svarat att ni inte …",
    },
    {
      avoid: "vilket enligt era svar kan …",
      use: "vilket kan … (the inference is the report's, never the respondents')",
    },
    {
      avoid: "etablerad praxis / väl etablerad",
      use: "förekommer, enligt era svar",
    },
    {
      avoid: "blir slutsatsen att … (an inference from a blank)",
      use: "det framgår inte av era svar …",
    },
    {
      avoid: "betydande / avsevärd / kritisk",
      use: "stryk förstärkningsordet",
    },
    {
      avoid: "lovande / stark eller tydlig ambition",
      use: "beskriv vad ni svarat, utan värdering",
    },
  ],
};

const NO: WordList = {
  language: "Norwegian",
  evaluative: [
    "betydelig*",
    "kritisk*",
    "sterk*",
    "god praksis",
    "etablert praksis",
    "det mangler",
    "mangler informasjon",
    "mangler svar",
    "dere mangler",
    "utilstrekkelig*",
    "svak*",
    "solid*",
    "robust*",
    "avansert*",
  ],
  imperatives: [
    "Sikre",
    "Sørg",
    "Innfør",
    "Etabler",
    "Utvikle",
    "Opprett",
    "Styrk",
    "Utpek",
    "Implementer",
    "Definer",
    "Gjennomfør",
    "Vurder",
  ],
  subjects: [
    "(?:Organisasjonen|Vurderingen|Analysen|Rapporten) (?:viser|har|er|demonstrerer)",
  ],
  jargon: [
    "dere har svart",
    "dere svarte",
    "approach",
    "institusjonaliser*",
    "skaler* opp",
    "best practice",
  ],
  openers: [
    "Svarene deres tyder på at",
    "Selvevalueringen deres viser at",
    "Det går ikke fram av svarene deres om",
    "Det kan være verdt å diskutere",
  ],
  substitutions: [
    {
      avoid: "det mangler / mangler informasjon",
      use: "det går ikke fram av svarene deres",
    },
    { avoid: "kritisk", use: "sentral" },
    { avoid: "institusjonalisere", use: "bli en del av ordinær drift" },
    { avoid: "skalere opp", use: "brukes bredere" },
    { avoid: "betydelig / kritisk", use: "stryk forsterkeren" },
  ],
};

const DA: WordList = {
  language: "Danish",
  evaluative: [
    "betydelig*",
    "kritisk*",
    "stærk*",
    "god praksis",
    "etableret praksis",
    "der mangler",
    "mangler information*",
    "mangler svar",
    "I mangler",
    "utilstrækkelig*",
    "svag*",
    "solid*",
    "robust*",
    "avanceret*",
  ],
  imperatives: [
    "Sikr",
    "Sørg",
    "Indfør",
    "Etabler",
    "Udvikl",
    "Opret",
    "Styrk",
    "Udpeg",
    "Implementer",
    "Definer",
    "Gennemfør",
    "Overvej",
  ],
  subjects: [
    "(?:Organisationen|Vurderingen|Analysen|Rapporten) (?:viser|har|er|demonstrerer)",
  ],
  jargon: [
    "i har svaret",
    "i svarede",
    "approach",
    "institutionaliser*",
    "skaler* op",
    "best practice",
  ],
  openers: [
    "Jeres svar tyder på, at",
    "Jeres selvevaluering viser, at",
    "Det fremgår ikke af jeres svar, om",
    "Det kan være værd at drøfte",
  ],
  substitutions: [
    {
      avoid: "der mangler / mangler information",
      use: "det fremgår ikke af jeres svar",
    },
    {
      avoid: "kritisk / centralt / särskilt viktigt",
      use: "stryk ordet — säg vad som står på spel i stället",
    },
    { avoid: "institutionalisere", use: "blive en del af den daglige drift" },
    { avoid: "skalere op", use: "bruges bredere" },
    { avoid: "betydelig / kritisk", use: "fjern forstærkeren" },
  ],
};

const WORD_LISTS: Readonly<Record<string, WordList>> = {
  en: EN,
  sv: SV,
  no: NO,
  da: DA,
};

/** The English list always applies; the locale's own list is added when it exists. */
function listsFor(locale: string): readonly WordList[] {
  const own = WORD_LISTS[locale];
  return own && own !== EN ? [EN, own] : [EN];
}

// =============================================================================
// Client examples
// =============================================================================

/**
 * Before/after pairs from the client's ticket (Swedish). The "after" wording
 * is the client's own, with the address normalised to the second person
 * plural. Used verbatim in the prompt and as fixtures in the lint tests.
 */
export const CLIENT_EXAMPLES: ReadonlyArray<{
  readonly before: string;
  readonly after: string;
}> = [
  {
    before:
      "Datadriven beslutsfattning och återanvändning av data är etablerade praxis, vilket skapar förutsättningar för effektiva och sömlösa processer.",
    after:
      "Er självskattning tyder på att datadrivet beslutsfattande och återanvändning av data förekommer, vilket i sin tur kan ge förutsättningar för mer effektiva och sömlösa processer.",
  },
  {
    before:
      "Tjänsten är tydligt riktad mot företag, men det saknas information om hur andra berörda gruppers behov har identifierats och vägts in i utformningen.",
    after:
      "Era svar tyder på att tjänsten kanske främst är riktad mot en grupp, exempelvis företag, men informationen kan behöva utformas utifrån behoven hos andra berörda grupper.",
  },
  {
    before:
      "Bedömningen visar att organisationen har börjat sätta människors behov i centrum.",
    after:
      "Er självskattning visar att ni kan ha börjat ett arbete med att sätta människors behov i centrum, men att det finns osäkerheter kring hur det arbetet är förankrat.",
  },
];

// =============================================================================
// Lint
// =============================================================================

const LETTER = "\\p{L}";

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "etablerad* praxis" → /(?<!\p{L})etablerad\p{L}*\s+praxis(?!\p{L})/giu */
export function termRegex(pattern: string): RegExp {
  const body = pattern
    .split(" ")
    .map((word) =>
      word.endsWith("*")
        ? `${escapeRegex(word.slice(0, -1))}${LETTER}*`
        : escapeRegex(word),
    )
    .join("\\s+");
  return new RegExp(`(?<!${LETTER})${body}(?!${LETTER})`, "giu");
}

export const displayTerm = (pattern: string) => pattern.replaceAll("*", "");

const SENTENCE_START = "(?:^|[.!?:]\\s+|\\n\\s*)";

function imperativeRegex(verbs: readonly string[]): RegExp {
  const alternatives = verbs.map((verb) => escapeRegex(verb)).join("|");
  return new RegExp(`${SENTENCE_START}(${alternatives})(?!${LETTER})`, "gu");
}

function subjectRegex(source: string): RegExp {
  return new RegExp(`${SENTENCE_START}(${source})`, "gu");
}

/**
 * Question ids as they appear in the submission (`q16-innovation-function`,
 * `project-description`). They belong in the `basedOn` arrays and nowhere in
 * the prose — a reader must never see "(baserat på q16-innovation-function)".
 */
const QUESTION_ID = new RegExp(
  `(?<![${LETTER}\\d-])(?:q\\d{1,2}(?:-[a-z]+)+|project-description|target-audience|role-in-organization)(?![${LETTER}\\d-])`,
  "gu",
);

/**
 * Report keys whose strings are not the model's prose: principle titles (which
 * include the compass's own "Säkerställ inkludering"), the question-id arrays,
 * and the observations, which quote the form's own labels verbatim.
 */
const NON_PROSE_KEYS = new Set([
  "areaName",
  "relatedAreas",
  "basedOn",
  // Written by code from the form's own option labels and question texts.
  "keyObservations",
]);

export function excerptAround(
  text: string,
  index: number,
  length: number,
): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(text.length, index + length + 40);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

/**
 * Banned phrases with one safe replacement each, applied by code before the
 * repair asks the model anything. Only phrases whose substitution cannot
 * change what a sentence says belong here — the double conditional, and the
 * opener the register already replaces one-for-one. Eval runs showed the
 * model fixing one of these and introducing a grounding fault in the same
 * rewrite, then swapping them back on the next attempt; code ends that.
 */
const LITERAL_FIXES: Readonly<Record<string, ReadonlyArray<[RegExp, string]>>> =
  {
    sv: [
      [/skulle kunna ge(?!\p{L})/giu, "kan ge"],
      [/Ni kan vilja diskutera/gu, "Det kan vara värt att diskutera"],
      [/ni kan vilja diskutera/gu, "det kan vara värt att diskutera"],
    ],
  };

/** `text` with every literal fix of the locale applied. */
export function applyLiteralFixes(text: string, locale: string): string {
  const rules = LITERAL_FIXES[locale] ?? [];
  return rules.reduce((out, [from, to]) => out.replace(from, to), text);
}

/**
 * Lint one string against the register: banned evaluative words and jargon
 * (any inflection), sentence-initial imperatives and third-person subject
 * openers, plus question ids leaked into prose. The English list always
 * applies, the locale's own list when one exists. Returns an empty array for
 * compliant text.
 */
export function lintText(text: string, locale: string): LintFinding[] {
  const findings: LintFinding[] = [];

  for (const match of text.matchAll(QUESTION_ID)) {
    findings.push({
      category: "id-leak",
      term: match[0],
      excerpt: excerptAround(text, match.index, match[0].length),
    });
  }

  for (const list of listsFor(locale)) {
    for (const [category, patterns] of [
      ["evaluative", list.evaluative],
      ["jargon", list.jargon],
    ] as const) {
      for (const pattern of patterns) {
        for (const match of text.matchAll(termRegex(pattern))) {
          findings.push({
            category,
            term: displayTerm(pattern),
            excerpt: excerptAround(text, match.index, match[0].length),
          });
        }
      }
    }

    if (list.imperatives.length > 0) {
      for (const match of text.matchAll(imperativeRegex(list.imperatives))) {
        findings.push({
          category: "imperative",
          term: match[1],
          excerpt: excerptAround(text, match.index, match[0].length),
        });
      }
    }

    for (const source of list.subjects) {
      for (const match of text.matchAll(subjectRegex(source))) {
        findings.push({
          category: "subject",
          term: match[1],
          excerpt: excerptAround(text, match.index, match[0].length),
        });
      }
    }
  }

  return findings;
}

/**
 * Lint every prose field of a report (or any nested value), tagging each
 * finding with the dotted path of the field it came from. Principle titles
 * and the `basedOn` id arrays are skipped: they are not prose.
 */
export function lintReport(report: unknown, locale: string): LintFinding[] {
  const findings: LintFinding[] = [];

  const walk = (value: unknown, path: string) => {
    if (typeof value === "string") {
      for (const finding of lintText(value, locale)) {
        findings.push({ ...finding, path });
      }
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => {
        walk(item, `${path}[${String(index)}]`);
      });
    } else if (value !== null && typeof value === "object") {
      for (const [key, nested] of Object.entries(value)) {
        if (NON_PROSE_KEYS.has(key)) continue;
        walk(nested, path ? `${path}.${key}` : key);
      }
    }
  };

  walk(report, "");
  return findings;
}

// =============================================================================
// Prompt
// =============================================================================

const RULES = [
  'Address the reader in the second person plural (Swedish ni/er, Norwegian dere, Danish I/jeres, English you). The subject of every claim is the answers or the self-assessment, never "the organisation" in the third person.',
  "Open every statement about the organisation from the answers, using the openers below or close variants — as an interpretation across the answers, never by restating one answer (the observations already quote every answer verbatim). Refer to free-text answers as the respondents' own description.",
  'Consequences are possibilities, never facts: "can give", "may in turn", "could make it harder to". Never "creates", "leads to", "means that".',
  "Absence is not deficit. Say what the answers do not show, or which questions were not answered. Never say something is lacking, missing or insufficient.",
  'Discussion points are questions to the organisation, modelled on the compass\'s own challenge prompts ("Who in your organisation looks after …?", "How would you …?"), or "You may want to discuss …". Never open a sentence with an imperative verb, and never give instructions.',
  "No intensifiers, grades or evaluative adjectives, and no management or English loan vocabulary in Nordic text. Be precise about the answers and humble about the world: name the concrete answer and the concrete topic, and hedge only the step from answer to reality. Cautious must not mean vague.",
];

/**
 * The register block of the analysis system prompt for a report language.
 * The English word list is always included; the locale's own list, openers
 * and subject patterns are added when they exist.
 */
export function buildRegisterPrompt(locale: string): string {
  const lists = listsFor(locale);
  const own = lists.length > 1 ? lists[1] : undefined;

  const openers = own
    ? own.openers.map((opener) => `"${opener}"`).join(", ")
    : `${EN.openers.map((opener) => `"${opener}"`).join(", ")} (translate these patterns into the report language)`;

  const banned = lists
    .map(
      (list) =>
        `${list.language}: ${[...list.evaluative, ...list.jargon].map(displayTerm).join(", ")}`,
    )
    .join("\n");

  const imperatives = lists
    .map((list) => `${list.language}: ${list.imperatives.join(", ")}`)
    .join("\n");

  const subjects = lists
    .flatMap((list) =>
      list.subjects.map((source) =>
        source.replaceAll("(?:", "(").replaceAll("|", " / "),
      ),
    )
    .join("; ");

  const substitutions = (own ?? EN).substitutions
    .map(({ avoid, use }) => `- not "${avoid}" → ${use}`)
    .join("\n");

  const examples = CLIENT_EXAMPLES.map(
    ({ before, after }) => `Not: ${before}\nRather: ${after}`,
  ).join("\n\n");

  return `## Register (CRITICAL — applies to every string field in the report)
The report is material for a discussion inside the organisation, written to colleagues in the public sector. It reflects on what the respondents answered. It never states how things are in the organisation, and it never grades or instructs.

Rules:
${RULES.map((rule, index) => `${String(index + 1)}. ${rule}`).join("\n")}

Required openers for claims about the organisation: ${openers}.

Do not use these words in any inflection:
${banned}

Do not open a sentence with these verbs (or any other imperative):
${imperatives}

Do not open a claim with a third-person subject such as: ${subjects}.

Write this, not that:
${substitutions}

Question ids such as q16-innovation-function or project-description belong only in the basedOn fields. Never write them in any prose field.

Examples from the client, in Swedish, taken from another organisation's report. Apply the same pattern in the report language, but never reuse or copy their content or subjects: write about this submission only.

${examples}`;
}

/**
 * One short paragraph for the tail of each generation prompt, where the model
 * reads last: the substitutions for the words it most often gets wrong, and
 * the two structural rules it most often breaks.
 */
export function registerReminder(locale: string): string {
  const list = WORD_LISTS[locale] ?? EN;
  const pairs = list.substitutions
    .map(({ avoid, use }) => `not "${avoid}" but ${use}`)
    .join("; ");
  return `Register reminder: ${pairs}. Question ids belong only in basedOn, never in prose. No sentence opens with an imperative verb, and no claim opens with "${list.subjects[0]?.split(" ")[0].replace("(?:", "").split("|")[0] ?? "the organisation"}" as its subject — the subject is your answers.`;
}
