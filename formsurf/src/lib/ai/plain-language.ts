/**
 * Plain-language (klarspråk) rules for model-written text: chat answers and
 * analysis reports, for every form.
 *
 * Used by the HCG analysis writer (analysis-prompts.ts), every AI risk
 * generation call (`languageInstruction` in section-prompts.ts) and the chat
 * system messages (FormService). Only `no` is enabled, and the Norwegian
 * part has not been reviewed by a native speaker.
 *
 * Three layers:
 * - `GENERIC_RULES`: how a sentence is built, in any language. Written
 *   without examples so they read the same in every locale. Each says
 *   whether chat gets it too.
 * - `GUIDES`: per language, the examples that show the rules, the
 *   "instead of X, write Y" word list, and the few rules that only exist in
 *   that language. Only `no` (bokmål) has one so far; every other language
 *   gets the generic rules alone.
 * - `WritingPolicy`: per form. Whether the text may instruct is the form's
 *   call, not plain language's — the official guides all recommend the
 *   imperative for instructions ("Send skjemaet til …"); HCG never instructs
 *   (FEEDBACK.md N11, G2/G3), the AI risk report recommends actions.
 *
 * How this meets the HCG register (forms/hcg-self-assessment/analysis-register.ts):
 * the register says how the report may speak (whose claim it is, no grades,
 * no instructions); this says how a sentence is built and which words it
 * uses. Where they meet, the register wins — see `CHANNEL_RULES.report`.
 *
 * No `server-only` import: the prompt builders run in unit tests and evals.
 */

export type Pair = { readonly avoid: string; readonly use: string };

/** Where the text appears: a chat answer to one person, or a generated report. */
export type PlainLanguageChannel = "chat" | "report";

/**
 * What a form allows its model-written text to do, declared once per form
 * (`Form.writing`) and read by both its chat and its report prompts.
 */
export type WritingPolicy = {
  /**
   * "never": the text guides and leaves the decision to the reader — no
   * advice phrased as an instruction, no sentence opening with an imperative
   * (HCG: FEEDBACK.md N11, G2/G3). "allowed": the text may recommend
   * actions (AI risk: recommendations and a roadmap).
   */
  readonly instructions: "allowed" | "never";
  /**
   * "attributed": the form's register requires every statement about the
   * reader's organisation to say whose claim it is (HCG: what the
   * respondents answered or described, never how things are). Plain
   * language shortens sentences and cuts qualifiers, and in the eval the
   * attribution was what got cut — so a report under this policy is told
   * that those words are content. "direct" (the default): no such register.
   */
  readonly claims?: "attributed" | "direct";
};

/** For a form that declares no policy: what the prompts did before. */
export const DEFAULT_WRITING_POLICY: WritingPolicy = {
  instructions: "allowed",
};

// =============================================================================
// Generic rules — every language
// =============================================================================

type Rule = {
  readonly text: string;
  /** Also given to chat. Chat answers are two or three sentences; reports get every rule. */
  readonly chat: boolean;
};

/**
 * The advice the official guidance shares across sv/no/da/fi/en (ISOF,
 * Språkrådet, Dansk Sprognævn, Kotus, the European Commission), phrased
 * without examples so it reads the same in every locale. The examples live
 * in the language guides.
 */
const GENERIC_RULES: readonly Rule[] = [
  // Reader and purpose
  {
    text: "Write for the person reading, who may not know the subject. Include only what they need to understand the point; leave out the rest.",
    chat: false,
  },
  { text: "Put the main point first, then the details.", chat: true },
  // Sentences
  {
    text: "One point per sentence. Prefer short main clauses and split long sentences; move a long insertion into its own sentence. Do not open most sentences with a subordinate clause: put the main clause first.",
    chat: true,
  },
  {
    text: "Show how short sentences connect with linking words (therefore, but, still, because, also).",
    chat: false,
  },
  {
    text: "Use active voice and name who does what. Use the verb, not a noun made from it, and avoid impersonal constructions that hide who acts.",
    chat: true,
  },
  {
    text: 'Prefer a positive sentence to a negated one where the meaning stays exactly the same ("closed on Sundays", not "not open on Sundays"): readers easily miss a negation. Keep a negation wherever it carries the meaning, such as a prohibition, a risk, a no that was answered, or an answer that was neither a yes nor a no.',
    chat: false,
  },
  // Words
  {
    text: "Choose everyday, concrete words over abstract ones, and short words over long ones. Split long compounds where the meaning survives. Cut filler words and qualifiers that add nothing.",
    chat: true,
  },
  {
    text: "No metaphors or idioms, and no English loan words where the language has its own word.",
    chat: true,
  },
  {
    text: "Explain a technical or legal term the first time it appears, with a real explanation — not a circular definition, not only an example.",
    chat: true,
  },
  {
    text: "Write words out instead of abbreviating them. An acronym better known than its full name (EU, GDPR) is written out the first time with the acronym in parentheses.",
    chat: true,
  },
  {
    text: "Summarise legal text in your own words instead of quoting it, and put a legal reference at the end of the sentence, not at its start.",
    chat: false,
  },
  // Layout
  {
    text: "Short paragraphs, one point each. No italics and no words in capitals; keep punctuation simple — a new sentence instead of a slash or a semicolon, and a parenthesis only for an acronym after its full name.",
    chat: false,
  },
];

const CHANNEL_RULES: Readonly<Record<PlainLanguageChannel, readonly string[]>> =
  {
    chat: ["Address the user directly, in the second person singular."],
    report: [
      "These rules govern how a sentence is built and which words it uses. They never change what a sentence claims or whose claim it is: where other rules in this prompt say how to address the reader, whose claim a statement is, or how to report an answer, follow those first and apply plain language inside them.",
    ],
  };

/**
 * For a form whose register attributes every claim (`claims: "attributed"`).
 * A report only: a chat answer explains the form and states nothing about
 * the organisation.
 */
const ATTRIBUTED_CLAIM_RULES: Readonly<
  Record<PlainLanguageChannel, readonly string[]>
> = {
  report: [
    "The words that say a statement is what the respondents answered or described, or a reading across their answers, are content, never filler or a qualifier to cut: keep them, however short the sentence becomes. When you split a long sentence, every part that says something about the reader's organisation carries those words itself; continuing from an attributed sentence does not attribute the next one. A hedge that marks an interpretation or a possible consequence as one is content in the same way. So is what was answered: never trade the wording of an answer for a shorter or more everyday word that says something else.",
  ],
  chat: [],
};

/**
 * "never" is about what the organisation should do or decide. A report has
 * nothing else to say, so it bans the imperative outright; a chat answer
 * also explains how to use the form ("Klikk på Neste"), which is help, not
 * advice, and keeps the plain-language imperative for that.
 */
const INSTRUCTION_RULES: Readonly<
  Record<
    WritingPolicy["instructions"],
    Readonly<Record<PlainLanguageChannel, string>>
  >
> = {
  never: {
    report:
      "Never instruct or command the reader, and never open a sentence with an imperative verb, even where plain-language guidance would: guide, and leave the decision to the reader.",
    chat: "Never tell the organisation what it should do or decide: guide the reflection and leave the decision to the reader. Explaining how to use this form (where to go next, what a question asks) is help, not advice, and may be said directly.",
  },
  allowed: {
    report:
      "When you recommend an action, say who does it and use the verb in the active voice. Never soften a risk or a shortcoming to make a sentence read more positively.",
    chat: "When you recommend an action, say who does it and use the verb in the active voice. Never soften a risk or a shortcoming to make a sentence read more positively.",
  },
};

// =============================================================================
// Language guides
// =============================================================================

type LanguageGuide = {
  /** Language name as the prompt says it, e.g. "Norwegian bokmål". */
  readonly language: string;
  /** The sources, as the prompt names them. */
  readonly sources: string;
  /** Rules that exist only in this language. */
  readonly rules: readonly Rule[];
  /** Rules that exist only in this language, for chat answers. */
  readonly chatRules: readonly string[];
  /** Before/after sentences that show the generic rules in this language. */
  readonly examples: readonly Pair[];
  /** "Instead of X, write Y" — matched in any inflection. */
  readonly words: readonly Pair[];
};

/**
 * Norwegian bokmål. Sources, paraphrased (the rules) and excerpted (the
 * examples and word pairs):
 * - Språkrådet, "Generelle skriveråd" (bokmål):
 *   https://sprakradet.no/klarsprak/om-skriving/generelle-skriverad-bokmal/
 * - Språkrådet, "Skriveråd for ulike teksttypar", the web text and form
 *   sections: https://sprakradet.no/klarsprak/om-skriving/skriverad-for-ulike-teksttypar/
 * - Språkrådet, "Kansellisten":
 *   https://sprakradet.no/klarsprak/om-skriving/kansellisten/ — about 140
 *   entries; kept are those a model writing about forms, digital services,
 *   AI risk and public-sector governance plausibly produces.
 * - KS, "Klarspråk for alle" (03-2018), checkpoints 3–9:
 *   https://www.ks.no/globalassets/fagomrader/digitalisering/klart-sprak/klarsprak---veiledning-a4_f41.pdf
 */
const NO: LanguageGuide = {
  language: "Norwegian bokmål",
  sources:
    "Språkrådet's writing advice, its word list Kansellisten, and KS's checklist \"Klarspråk for alle\"",
  rules: [
    {
      text: 'Avoid substantivsyke (noun-heavy phrasing) and "ved" + noun constructions that hide who acts.',
      chat: true,
    },
    {
      text: 'Linking words: "derfor", "men", "likevel", "fordi", "siden", "dessuten", "altså".',
      chat: false,
    },
  ],
  chatRules: [
    'Address the user as "du".',
    "If the user writes nynorsk, answer in nynorsk and follow the same advice.",
  ],
  examples: [
    // Språkrådet: noun style, passive voice, bureaucratic openers
    {
      avoid: "Saken ble gjort til gjenstand for drøfting",
      use: "Saken ble drøftet",
    },
    {
      avoid: "Søknad kan ikke sendes elektronisk",
      use: "Du kan ikke sende søknaden elektronisk",
    },
    {
      avoid: "Dette vedtaket kan påklages",
      use: "Du kan klage på dette vedtaket",
    },
    {
      avoid: "kan fås ved henvendelse til",
      use: "kan du få hvis du henvender deg til",
    },
    { avoid: "I egenskap av å være byggherre", use: "Som byggherre" },
    // KS: main clause first, positive phrasing, acronyms
    {
      avoid: "Når det er stevner, er svømmehallen stengt",
      use: "Svømmehallen er stengt når det er stevner",
    },
    {
      avoid: "Det er ikke åpent på søndager",
      use: "Det er stengt på søndager",
    },
    { avoid: "GDPR (first mention)", use: "personvernforordningen (GDPR)" },
  ],
  words: [
    // Kansellisten
    { avoid: "angående / vedrørende", use: "om" },
    { avoid: "anføre", use: "oppgi" },
    { avoid: "anses som", use: "regnes som" },
    { avoid: "anvendelse", use: "bruk" },
    { avoid: "komme til anvendelse", use: "gjelde" },
    { avoid: "avgi", use: "gi" },
    { avoid: "begjære / henstille til", use: "be om" },
    { avoid: "bekjentgjøre", use: "gjøre kjent" },
    { avoid: "beskaffenhet", use: "art, type" },
    { avoid: "besitte", use: "ha" },
    { avoid: "besørge", use: "sørge for, ordne" },
    { avoid: "bevirke", use: "føre til" },
    { avoid: "erverve", use: "skaffe seg, få" },
    { avoid: "etterleve", use: "følge" },
    { avoid: "forefinnes / foreligge", use: "finnes, være" },
    { avoid: "foreliggende", use: "denne, dette" },
    { avoid: "forestå", use: "lede, sørge for" },
    { avoid: "for så vidt gjelder / hva gjelder", use: "når det gjelder" },
    { avoid: "fremgå", use: "stå, være" },
    { avoid: "fremkomme", use: "komme fram (often drop it)" },
    { avoid: "som følge av at", use: "fordi, siden" },
    { avoid: "henhøre", use: "høre til" },
    { avoid: "hensynta", use: "ta hensyn til" },
    { avoid: "herunder", use: "blant annet" },
    { avoid: "imøtese", use: "se fram til" },
    { avoid: "inneværende", use: "dette, denne" },
    { avoid: "likeledes / tillike", use: "også" },
    { avoid: "medføre", use: "føre til, innebære" },
    { avoid: "i medhold av", use: "etter, med hjemmel i" },
    { avoid: "medvirke", use: "bidra til, delta" },
    { avoid: "X omfattes av Y", use: "Y gjelder for X" },
    { avoid: "opphøre", use: "slutte, ta slutt" },
    { avoid: "ovennevnte", use: "nevnte, som nevnt ovenfor" },
    { avoid: "påkrevd", use: "nødvendig" },
    { avoid: "påregne", use: "regne med" },
    { avoid: "samtlige", use: "alle" },
    { avoid: "så fremt", use: "hvis" },
    { avoid: "således", use: "slik, dermed" },
    { avoid: "tilkomme", use: "ha rett til, ha krav på" },
    { avoid: "underrette", use: "gi beskjed, informere" },
    { avoid: "unnlate å", use: "la være å, or ikke + verb" },
    { avoid: "utgjøre", use: "være" },
    {
      avoid: "utøve (an activity; utøve rettigheter or myndighet stays)",
      use: "drive med",
    },
    { avoid: "i det vesentlige", use: "stort sett, for det meste" },
    { avoid: "yte", use: "gi" },
    { avoid: "ytterligere", use: "flere, mer" },
    // KS checkpoints 6–9: long, abstract and figurative words, abbreviations
    { avoid: "dersom", use: "hvis" },
    { avoid: "fortrinnsvis", use: "helst" },
    { avoid: "igangsette", use: "sette i gang" },
    { avoid: "kontaktinformasjon", use: "kontakt" },
    { avoid: "kompetanseheving", use: "opplæring, kurs" },
    { avoid: "konsultasjon", use: "time, samtale" },
    { avoid: "problemstilling", use: "problem, spørsmål" },
    { avoid: "legge noe på is", use: "utsette" },
    { avoid: "bl.a. / kl. / kr", use: "blant annet / klokka / kroner" },
  ],
};

const GUIDES: Readonly<Record<string, LanguageGuide>> = { no: NO };

/** The language's word list ("avoid" → "use"), empty where it has no guide. Read by the evals. */
export const plainLanguageWords = (locale: string): readonly Pair[] =>
  GUIDES[locale]?.words ?? [];

// =============================================================================
// Prompt
// =============================================================================

const formatPairs = (pairs: readonly Pair[]) =>
  pairs.map(({ avoid, use }) => `- ${avoid} → ${use}`).join("\n");

const numbered = (rules: readonly string[]) =>
  rules.map((rule, index) => `${String(index + 1)}. ${rule}`).join("\n");

const forChannel = (rules: readonly Rule[], channel: PlainLanguageChannel) =>
  rules
    .filter((rule) => channel === "report" || rule.chat)
    .map((rule) => rule.text);

/**
 * The plain-language block for a prompt, in every report language: the
 * generic rules, and where the language has a guide, its own rules, example
 * sentences and word list. Chat gets the rules that matter in a two-sentence
 * answer and the word list; a report gets every rule and the examples too.
 * (Norwegian only until 10.12; the generic rules were written for all.)
 */
export function buildPlainLanguagePrompt({
  locale,
  channel,
  policy = DEFAULT_WRITING_POLICY,
}: {
  readonly locale: string;
  readonly channel: PlainLanguageChannel;
  readonly policy?: WritingPolicy;
}): string {
  const guide = GUIDES[locale];

  const rules = [
    ...forChannel(GENERIC_RULES, channel),
    ...forChannel(guide?.rules ?? [], channel),
    ...CHANNEL_RULES[channel],
    ...(policy.claims === "attributed" ? ATTRIBUTED_CLAIM_RULES[channel] : []),
    ...(channel === "chat" ? (guide?.chatRules ?? []) : []),
    INSTRUCTION_RULES[policy.instructions][channel],
  ];

  const following = guide ? `, following ${guide.sources}` : "";
  const sections = [
    `## Plain language (CRITICAL — applies to every sentence you write)
Write plain ${guide?.language ?? "language"}${following}: the reader should understand the text on first reading.

Rules:
${numbered(rules)}`,
  ];
  if (channel === "report" && guide?.examples.length) {
    sections.push(`Build sentences like this:\n${formatPairs(guide.examples)}`);
  }
  if (guide?.words.length) {
    sections.push(
      `Use the everyday word, in any inflection:\n${formatPairs(guide.words)}`,
    );
  }
  return sections.join("\n\n");
}
