/**
 * Register rules for the HCG analysis report — the single source of truth for
 * how the report is allowed to speak.
 *
 * The analysis system prompt is built from this module: the rules, the banned
 * words, the required openers and the client's own before/after examples are
 * rendered into the prompt the writer reads and the rubric the reviewer judges
 * against. The prose rules and word lists mirror
 * docs/ANALYSIS-LANGUAGE-GUIDE.md, the version shared with the client.
 *
 * Nothing here matches against generated prose. A word-list lint and three
 * literal substitutions used to, and were removed: across five finished
 * reports they produced eight findings, of which the only hard-gating one was
 * a false positive ("otillräcklig" inside "varken tillräckliga eller
 * otillräckliga"), and the substitutions never reached their own flagship
 * case. Register faults are judged by the model reviewer, which reads these
 * same rules.
 *
 * Origin: Digg/Digdir ticket "Ton och språk i analysdelen" (2026-09-02) and
 * the earlier language feedback logged in FEEDBACK.md (E16, E17, N1, HCG-038).
 *
 * No `server-only` import: the prompt builders run in unit tests and evals.
 */

// =============================================================================
// Types
// =============================================================================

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
  /** The language's own wording for the examples quoted in the prompts. */
  readonly phrases: Phrases;
};

/**
 * The example wording the prompts quote, in one language. The prompts are in
 * English but quote what a sentence should and should not look like, and a
 * model copies a quoted example into the report as it stands: Swedish
 * examples put "Era svar tyder på at dere …" into Norwegian reports. Each
 * prompt therefore quotes the report language's own phrases; a language
 * without a list gets the English ones. The Swedish phrases are the wording
 * the prompts quoted before the phrasebook, unchanged.
 */
export type Phrases = {
  /** What one answer said. */
  readonly answered: string;
  /** A reading across several answers. */
  readonly readAcross: string;
  /** The not-shown opener, for a blank or skipped question. */
  readonly notShown: string;
  /** The not-shown claim about a dimension the form never asked. */
  readonly notShownHow: string;
  /** Three wordings of that same claim, for the repair. */
  readonly notShownVariants: readonly [string, string, string];
  readonly how: string;
  readonly who: string;
  /** The invitation to discuss, as an opener. */
  readonly discuss: string;
  readonly discussHow: string;
  /** "leaves open how", mid-sentence. */
  readonly leavesOpen: string;
  /** The report's own inference … */
  readonly inference: string;
  /** … wrongly attributed to the respondents. */
  readonly inferenceAttributed: string;
  /** Grading of a high answer. */
  readonly graded: readonly string[];
  /** Flat facts about the organisation; the first is the budget case. */
  readonly flatFacts: readonly [string, string, string];
  /** The budget case, attributed. */
  readonly attributedFact: string;
  /** What the budget is for, completing both budget sentences. */
  readonly factTopic: string;
  /** Measures smuggled into a discussion point. */
  readonly measures: readonly string[];
  /**
   * Examples only the reviewer's brief quotes. The brief quoted them in
   * Swedish for every report language; it now quotes the report's own.
   */
  readonly review: {
    /** "According to your answers", an attributing opener. */
    readonly accordingTo: string;
    /** "You describe that", opening a sentence and inside one. */
    readonly describes: string;
    readonly describesMid: string;
    /** A yes reported plainly: "You have answered that you have". */
    readonly answeredHave: string;
    /** Sentence openings that are never a question. */
    readonly notShownStems: readonly [string, string, string];
    /** Hedged consequences: one that hinders, one that helps. */
    readonly consequences: readonly [string, string];
    /** A yes written as a beginning, and as an attitude. */
    readonly weakened: readonly [string, string];
    /** The same weakening behind an attributing opener. */
    readonly weakenedAttributed: string;
    /** A solution stated inside a point. */
    readonly solutions: readonly [string, string];
    /** Questions that name a role or a budget and still pass. */
    readonly openQuestions: readonly [string, string];
  };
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
  jargon: [],
  openers: [
    "Your answers suggest that",
    "Your self-assessment indicates that",
    "You have answered that",
    "It may be worth discussing",
  ],
  phrases: {
    answered: "You have answered that",
    readAcross: "Your answers suggest that",
    notShown: "Your answers do not show whether",
    notShownHow: "your answers do not show how/which/why",
    notShownVariants: [
      "Your answers do not show how …",
      "it is unclear whether …",
      "it is not clear how …",
    ],
    how: "How …?",
    who: "Who in your organisation …?",
    discuss: "It may be worth discussing",
    discussHow: "It may be worth discussing how",
    leavesOpen: "leaves open how",
    inference: "which may",
    inferenceAttributed: "which, according to your answers, may",
    graded: ["have come a long way", "well integrated"],
    flatFacts: [
      "You have a dedicated budget",
      "There is an innovation function",
      "The mandate is not clear",
    ],
    attributedFact: "You have answered that you have a dedicated budget",
    factTopic: "for data quality",
    measures: [
      "for example by …",
      "Appointing/designing/introducing … could …",
    ],
    review: {
      accordingTo: "According to your answers",
      describes: "You describe that",
      describesMid: "you describe that",
      answeredHave: "You have answered that you have",
      notShownStems: ["it is not shown", "there is no", "it is unclear"],
      consequences: [
        "which may make it harder to",
        "which may make it easier to",
      ],
      weakened: [
        "you have started work on",
        "there is an awareness of the importance of",
      ],
      weakenedAttributed:
        "Your answers suggest that you have begun to reflect on",
      solutions: ["Such a function could", "Introducing X could"],
      openQuestions: [
        "Who in your organisation makes sure that",
        "How could a fixed budget",
      ],
    },
  },
  substitutions: [
    {
      avoid: "lacks / is missing / insufficient",
      use: "what you answered; only a blank or skipped question is something your answers do not show",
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
    "Ni har svarat att",
    "Det kan vara värt att diskutera",
  ],
  phrases: {
    answered: "Ni har svarat att",
    readAcross: "Era svar tyder på att",
    notShown: "Det framgår inte av era svar om",
    notShownHow: "det framgår inte av era svar hur/vilket/varför",
    notShownVariants: [
      "Era svar visar inte hur …",
      "det är oklart om …",
      "det framgår inte hur …",
    ],
    how: "Hur …?",
    who: "Vem hos er …?",
    discuss: "Det kan vara värt att diskutera",
    discussHow: "Det kan vara värt att diskutera hur",
    leavesOpen: "lämnar öppet hur",
    inference: "vilket kan",
    inferenceAttributed: "vilket enligt era svar kan",
    graded: ["kommit långt", "väl integrerat"],
    flatFacts: [
      "Ni har en avsatt budget",
      "Det finns en innovationsfunktion",
      "Mandatet är inte tydligt",
    ],
    attributedFact: "Ni har svarat att ni har en avsatt budget",
    factTopic: "för datakvalitet",
    measures: ["till exempel genom att …", "Att utse/utforma/införa … kan …"],
    review: {
      accordingTo: "Enligt era svar",
      describes: "Ni beskriver att",
      describesMid: "ni beskriver att",
      answeredHave: "Ni har svarat att ni har",
      notShownStems: ["det framgår inte", "det saknas", "det är oklart"],
      consequences: [
        "vilket kan göra det svårare att",
        "vilket kan underlätta",
      ],
      weakened: [
        "ni har påbörjat ett arbete med",
        "det finns en medvetenhet om vikten av",
      ],
      weakenedAttributed: "Era svar tyder på att ni har börjat reflektera över",
      solutions: ["En sådan funktion skulle kunna", "Att införa X kan"],
      openQuestions: [
        "Vem hos er ser till att",
        "Hur skulle en fast budget kunna",
      ],
    },
  },
  substitutions: [
    {
      avoid: "det saknas / saknas information",
      use: "vad ni svarat; bara en obesvarad eller överhoppad fråga är något era svar inte visar",
    },
    {
      avoid:
        "ni har svarat att X, ni har svarat att Y, ni har svarat att Z (en uppräkning)",
      use: 'läs över svaren ("Era svar tyder på att …") och säg vad de lämnar öppet — observationerna citerar redan varje svar; ett enskilt "Ni har svarat att …" är rätt form',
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
      avoid: "Ni har en avsatt budget … (ett påstående om organisationen)",
      use: "Ni har svarat att ni har en avsatt budget … — rapportera svaret, påstå inte världen",
    },
    {
      avoid: "det framgår inte av era svar om X (när X är besvarat med nej)",
      use: "Ni har svarat att ni inte … — ett nej är ett svar, inte en lucka",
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
  jargon: ["approach", "institusjonaliser*", "skaler* opp", "best practice"],
  openers: [
    "Svarene deres tyder på at",
    "Egenvurderingen deres viser at",
    "Dere har svart at",
    "Det kan være verdt å diskutere",
  ],
  phrases: {
    answered: "Dere har svart at",
    readAcross: "Svarene deres tyder på at",
    notShown: "Svarene deres viser ikke om",
    notShownHow: "svarene deres viser ikke hvordan/hvilken/hvorfor",
    notShownVariants: [
      "Svarene deres viser ikke hvordan …",
      "det er uklart om …",
      "det går ikke fram hvordan …",
    ],
    how: "Hvordan …?",
    who: "Hvem hos dere …?",
    discuss: "Det kan være verdt å diskutere",
    discussHow: "Det kan være verdt å diskutere hvordan",
    leavesOpen: "lar det stå åpent hvordan",
    inference: "noe som kan",
    inferenceAttributed: "noe som ifølge svarene deres kan",
    graded: ["kommet langt", "godt integrert"],
    flatFacts: [
      "Dere har et avsatt budsjett",
      "Det finnes en innovasjonsfunksjon",
      "Mandatet er ikke tydelig",
    ],
    attributedFact: "Dere har svart at dere har et avsatt budsjett",
    factTopic: "for datakvalitet",
    measures: ["for eksempel ved å …", "Å utpeke/utforme/innføre … kan …"],
    review: {
      accordingTo: "Ifølge svarene deres",
      describes: "Dere beskriver at",
      describesMid: "dere beskriver at",
      answeredHave: "Dere har svart at dere har",
      notShownStems: ["det går ikke fram", "det mangler", "det er uklart"],
      consequences: [
        "noe som kan gjøre det vanskeligere å",
        "noe som kan gjøre det lettere å",
      ],
      weakened: [
        "dere har startet et arbeid med",
        "det finnes en bevissthet om betydningen av",
      ],
      weakenedAttributed:
        "Svarene deres tyder på at dere har begynt å reflektere over",
      solutions: ["En slik funksjon kunne", "Å innføre X kan"],
      openQuestions: [
        "Hvem hos dere sørger for at",
        "Hvordan kunne et fast budsjett",
      ],
    },
  },
  substitutions: [
    {
      avoid: "det mangler / mangler informasjon",
      use: "det dere har svart; bare et ubesvart eller hoppet over spørsmål er noe svarene deres ikke viser",
    },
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
  jargon: ["approach", "institutionaliser*", "skaler* op", "best practice"],
  openers: [
    "Jeres svar tyder på, at",
    "Jeres selvevaluering viser, at",
    "I har svaret, at",
    "Det kan være værd at drøfte",
  ],
  phrases: {
    answered: "I har svaret, at",
    readAcross: "Jeres svar tyder på, at",
    notShown: "Det fremgår ikke af jeres svar, om",
    notShownHow: "det fremgår ikke af jeres svar, hvordan/hvilken/hvorfor",
    notShownVariants: [
      "Jeres svar viser ikke, hvordan …",
      "det er uklart, om …",
      "det fremgår ikke, hvordan …",
    ],
    how: "Hvordan …?",
    who: "Hvem hos jer …?",
    discuss: "Det kan være værd at drøfte",
    discussHow: "Det kan være værd at drøfte, hvordan",
    leavesOpen: "lader det stå åbent, hvordan",
    inference: "hvilket kan",
    inferenceAttributed: "hvilket ifølge jeres svar kan",
    graded: ["er nået langt", "godt integreret"],
    flatFacts: [
      "I har et afsat budget",
      "Der findes en innovationsfunktion",
      "Mandatet er ikke tydeligt",
    ],
    attributedFact: "I har svaret, at I har et afsat budget",
    factTopic: "til datakvalitet",
    measures: ["for eksempel ved at …", "At udpege/udforme/indføre … kan …"],
    review: {
      accordingTo: "Ifølge jeres svar",
      describes: "I beskriver, at",
      describesMid: "I beskriver, at",
      answeredHave: "I har svaret, at I har",
      notShownStems: ["det fremgår ikke", "der mangler", "det er uklart"],
      consequences: [
        "hvilket kan gøre det sværere at",
        "hvilket kan gøre det lettere at",
      ],
      weakened: [
        "I har påbegyndt et arbejde med",
        "der er en bevidsthed om vigtigheden af",
      ],
      weakenedAttributed:
        "Jeres svar tyder på, at I er begyndt at reflektere over",
      solutions: ["En sådan funktion ville kunne", "At indføre X kan"],
      openQuestions: [
        "Hvem hos jer sørger for, at",
        "Hvordan kunne et fast budget",
      ],
    },
  },
  substitutions: [
    {
      avoid: "der mangler / mangler information",
      use: "det, I har svaret; kun et ubesvaret eller oversprunget spørgsmål er noget, jeres svar ikke viser",
    },
    {
      avoid: "kritisk / centralt / særligt vigtigt",
      use: "stryg ordet — sig, hvad der står på spil, i stedet",
    },
    { avoid: "institutionalisere", use: "blive en del af den daglige drift" },
    { avoid: "skalere op", use: "bruges bredere" },
    { avoid: "betydelig / kritisk", use: "fjern forstærkeren" },
  ],
};

export const WORD_LISTS: Readonly<Record<string, WordList>> = {
  en: EN,
  sv: SV,
  no: NO,
  da: DA,
};

/** The report language's example phrases; English where it has no list. */
export const phrasesFor = (locale: string): Phrases =>
  (WORD_LISTS[locale] ?? EN).phrases;

/**
 * For a language without its own phrases: the prompts quote English ones,
 * which a model copies as readily as it copied the Swedish into Norwegian.
 * Empty where the language has its own.
 */
export const translatePhrasesNote = (
  locale: string,
  languageName: string,
): string =>
  WORD_LISTS[locale]
    ? ""
    : ` The example phrases quoted in this prompt are in English: write their equivalents in ${languageName}, never the English words.`;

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

/** "kritisk*" is listed with its inflection marker; the prompt shows "kritisk". */
export const displayTerm = (pattern: string) => pattern.replaceAll("*", "");

// =============================================================================
// Prompt
// =============================================================================

const RULES: ReadonlyArray<string | ((phrases: Phrases) => string)> = [
  'Address the reader in the second person plural (Swedish ni/er, Norwegian dere, Danish I/jeres, English you). The subject of every claim is the answers or the self-assessment, never "the organisation" in the third person.',
  (p: Phrases) =>
    `Open every statement about the organisation from the answers, using the openers below or close variants. "${p.answered} …" for what one answer said and "${p.readAcross} …" for a reading across several are both the required form; the fault is walking through the answers one by one, which the observations already do verbatim. Refer to free-text answers as the respondents' own description.`,
  'Consequences are possibilities, never facts: "can give", "may in turn", "could make it harder to". Never "creates", "leads to", "means that".',
  "Absence is not deficit. Where a question was left blank or skipped, say that the answers do not show it; never say something is lacking, missing or insufficient. Where a question was answered, say what was answered — a no is a no, not a gap. Where the form never asked, write nothing about it as a gap: what the answers leave open is a question to the organisation, never a claim that the answers fail to show it.",
  'Discussion points are questions to the organisation, modelled on the compass\'s own challenge prompts ("Who in your organisation looks after …?", "How would you …?"), or "You may want to discuss …". Never open a sentence with an imperative verb, and never give instructions.',
  "No intensifiers, grades or evaluative adjectives, and no management or English loan vocabulary in Nordic text. Be precise about the answers and humble about the world: name the concrete answer and the concrete topic, and hedge only the step from answer to reality. Cautious must not mean vague.",
];

/**
 * The register block of the analysis system prompt for a report language.
 * The English word list is always included; the locale's own list, openers
 * and subject patterns are added when they exist.
 */
export function buildRegisterPrompt(
  locale: string,
  options: { readonly examples?: boolean } = {},
): string {
  const withExamples = options.examples ?? true;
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
${RULES.map((rule, index) => `${String(index + 1)}. ${typeof rule === "string" ? rule : rule(phrasesFor(locale))}`).join("\n")}

Required openers for claims about the organisation: ${openers}. The not-shown opener ("${phrasesFor(locale).notShown} …") belongs only to a question left blank or skipped; an answered question is reported as what was answered, and a dimension the form never asked is a question to the organisation.

Do not use these words in any inflection:
${banned}

Do not open a sentence with these verbs (or any other imperative):
${imperatives}

Do not open a claim with a third-person subject such as: ${subjects}.

Write this, not that:
${substitutions}

Question ids such as q16-innovation-function or project-description belong only in the basedOn fields. Never write them in any prose field.${
    withExamples
      ? `

Examples from the client, in Swedish, taken from another organisation's report. Apply the same pattern in the report language, but never reuse or copy their content or subjects: write about this submission only.

${examples}`
      : ""
  }`;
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
