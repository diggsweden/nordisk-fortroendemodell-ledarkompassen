import { describe, expect, it } from "vitest";

import {
  applyLiteralFixes,
  buildRegisterPrompt,
  CLIENT_EXAMPLES,
  lintReport,
  lintText,
  registerReminder,
} from "./analysis-register";

const categories = (text: string, locale: string) =>
  lintText(text, locale).map((f) => f.category);
const terms = (text: string, locale: string) =>
  lintText(text, locale).map((f) => f.term);

describe("lintText — the client's examples (sv)", () => {
  it("flags the unhedged 'etablerade praxis' claim", () => {
    const text =
      "Datadriven beslutsfattning och återanvändning av data är etablerade praxis, vilket skapar förutsättningar för effektiva och sömlösa processer.";
    expect(terms(text, "sv")).toContain("etablerad praxis");
  });

  it("flags 'det saknas information' as deficit framing", () => {
    const text =
      "Tjänsten är tydligt riktad mot företag, men det saknas information om hur andra berörda gruppers behov har identifierats och vägts in i utformningen.";
    expect(terms(text, "sv")).toContain("det saknas");
  });

  it("flags 'Bedömningen visar' as a third-person subject opener", () => {
    expect(
      categories("Bedömningen visar att organisationen …", "sv"),
    ).toContain("subject");
  });

  it("accepts the client's approved rewrites without findings", () => {
    for (const { after } of CLIENT_EXAMPLES) {
      expect(lintText(after, "sv")).toEqual([]);
    }
  });
});

describe("lintText — our own 14 Aug output (sv)", () => {
  it("flags 'Organisationen visar' plus the loan word 'ansats'", () => {
    const text =
      "Organisationen visar en medveten och strukturerad ansats för att sätta människors behov i centrum.";
    const findings = lintText(text, "sv");
    expect(findings.map((f) => f.category)).toContain("subject");
    expect(findings.map((f) => f.term)).toContain("ansats");
  });

  it("flags sentence-initial imperatives, including after a full stop", () => {
    const text =
      "Utse en tydlig ägare för framsyn och proaktivitet. Säkerställ långsiktigt ägarskap för framsynsarbetet.";
    const imperatives = lintText(text, "sv").filter(
      (f) => f.category === "imperative",
    );
    expect(imperatives.map((f) => f.term).sort()).toEqual([
      "Säkerställ",
      "Utse",
    ]);
  });

  it("does not flag the same verbs mid-sentence in lower case", () => {
    expect(
      lintText(
        "Det kan vara värt att säkerställa att någon äger frågan.",
        "sv",
      ),
    ).toEqual([]);
  });

  it("flags inflected intensifiers such as 'kritisk fråga' and 'betydande'", () => {
    expect(terms("Det är en kritisk fråga.", "sv")).toContain("kritisk");
    expect(terms("Det finns betydande brister.", "sv")).toContain("betydande");
  });

  it("accepts a discussion point written as a question", () => {
    expect(
      lintText(
        "Vem äger framsynsarbetet hos er när piloten är avslutad, och vilket mandat har den personen?",
        "sv",
      ),
    ).toEqual([]);
  });
});

describe("lintText — other locales", () => {
  it("applies the English list to English text", () => {
    const text =
      "The organisation demonstrates a strong commitment to privacy. Ensure ownership is assigned.";
    const found = lintText(text, "en");
    expect(found.map((f) => f.term)).toEqual(
      expect.arrayContaining(["demonstrates", "strong", "Ensure"]),
    );
    expect(found.map((f) => f.category)).toContain("subject");
  });

  it("applies the Norwegian list to Norwegian text", () => {
    expect(
      terms("Organisasjonen viser en sterk forpliktelse.", "no"),
    ).toContain("sterk");
    expect(
      categories("Organisasjonen viser en sterk forpliktelse.", "no"),
    ).toContain("subject");
  });

  it("falls back to the English list for locales without their own", () => {
    expect(terms("Ensure that the team has a budget.", "fi")).toContain(
      "Ensure",
    );
    expect(lintText("Vastauksenne viittaavat siihen, että …", "fi")).toEqual(
      [],
    );
  });
});

describe("lintReport", () => {
  it("walks every string field and reports the path of each finding", () => {
    const report = {
      assessmentSummary: {
        overallRecommendation: "Era svar tyder på att arbetet har påbörjats.",
        keyStrengths: ["Organisationen visar god praxis."],
      },
      areaAssessments: [
        {
          summary: "Era svar tyder på att en innovationsfunktion finns.",
          recommendations: [
            {
              title: "Säkerställ ägarskap",
              description: "Vem äger frågan hos er?",
            },
          ],
        },
      ],
      score: 65,
    };
    const findings = lintReport(report, "sv");
    expect(findings.map((f) => f.path).sort()).toEqual([
      "areaAssessments[0].recommendations[0].title",
      "assessmentSummary.keyStrengths[0]",
      "assessmentSummary.keyStrengths[0]",
    ]);
  });
});

describe("buildRegisterPrompt", () => {
  it("carries the rules, the target-language openers and word list, and the client's examples", () => {
    const prompt = buildRegisterPrompt("sv");
    expect(prompt).toContain("Era svar tyder på");
    expect(prompt).toContain("betydande");
    expect(prompt).toContain(CLIENT_EXAMPLES[0].before);
    expect(prompt).toContain(CLIENT_EXAMPLES[0].after);
  });

  it("always includes the English list, so unlisted locales still get a register", () => {
    const prompt = buildRegisterPrompt("fi");
    expect(prompt).toContain("significant");
    expect(prompt).toContain("Your answers suggest");
  });
});

describe("lintText — deficit framing vs. legitimate absence (sv)", () => {
  it("flags 'Det saknas information om' as deficit framing", () => {
    expect(
      terms("Det saknas information om hur ni följer upp.", "sv"),
    ).toContain("det saknas");
  });

  it("does not flag 'saknas' inside a hypothetical about the service", () => {
    expect(
      lintText(
        "Om sådana vägar saknas kan det innebära att vissa grupper inte nås.",
        "sv",
      ),
    ).toEqual([]);
  });

  it("does not flag 'väsentliga', which the questions themselves use", () => {
    expect(
      lintText(
        "Era svar tyder på att användarna kan se de väsentliga stegen i förväg.",
        "sv",
      ),
    ).toEqual([]);
  });
});

describe("lintReport — principle names", () => {
  it("ignores areaName and relatedAreas, which carry the compass's own principle titles", () => {
    const report = {
      areaAssessments: [
        {
          areaName: "Säkerställ inkludering — lämna ingen utanför",
          summary: "Era svar tyder på att ni samarbetar med intressenter.",
        },
      ],
      implementationRecommendations: [
        {
          actions: [
            {
              title: "Vem ansvarar hos er?",
              relatedAreas: ["Säkerställ inkludering — lämna ingen utanför"],
            },
          ],
        },
      ],
    };
    expect(lintReport(report, "sv")).toEqual([]);
  });
});

describe("registerReminder", () => {
  it("pairs the most-violated words with what to write instead", () => {
    const reminder = registerReminder("sv");
    expect(reminder).toContain("det saknas");
    expect(reminder).toContain("det framgår inte av era svar");
    expect(reminder).toContain("skala upp");
  });

  it("falls back to the English pairs for locales without their own", () => {
    expect(registerReminder("fi")).toContain("lacks");
  });
});

describe("lintText — question ids leaking into prose", () => {
  it("flags a question id written into a sentence, in any locale", () => {
    const findings = lintText(
      "Era svar tyder på att en innovationsfunktion finns (baserat på q16-innovation-function, project-description).",
      "sv",
    );
    expect(findings.map((f) => f.category)).toEqual(["id-leak", "id-leak"]);
    expect(findings.map((f) => f.term)).toEqual([
      "q16-innovation-function",
      "project-description",
    ]);
  });

  it("does not flag the ids where they belong: the basedOn arrays", () => {
    const report = {
      areaAssessments: [
        {
          summary: "Era svar tyder på att en innovationsfunktion finns.",
          basedOn: ["q16-innovation-function", "project-description"],
          recommendations: [
            {
              title: "Vem äger arbetet hos er?",
              description: "Era svar tyder på att frågan är öppen.",
              basedOn: ["q16-innovation-function"],
            },
          ],
        },
      ],
    };
    expect(lintReport(report, "sv")).toEqual([]);
  });
});

describe("lintText — second review round (sv)", () => {
  it("flags the new grading phrases", () => {
    expect(
      terms(
        "Era svar visar att ni har kommit långt med att återanvända data.",
        "sv",
      ),
    ).toContain("kommit långt");
    expect(terms("Det finns goda exempel på klarspråk.", "sv")).toContain(
      "goda exempel",
    );
    expect(terms("Detta är avgörande för inkluderingen.", "sv")).toContain(
      "avgörande",
    );
    expect(terms("Ni har en human-centrisk praktik.", "sv")).toContain(
      "human-centrisk",
    );
  });

  it("flags the disguised imperative 'Hur kan ni säkerställa'", () => {
    expect(
      terms("Hur kan ni säkerställa att texterna testas?", "sv"),
    ).toContain("hur kan ni säkerställa");
  });

  it("flags inferences attributed to the respondents", () => {
    expect(
      terms(
        "Ni förklarar varför invånare kontaktas, vilket enligt era svar kan stärka förtroendet.",
        "sv",
      ),
    ).toContain("enligt era svar kan");
  });

  it("no longer offers 'Att diskutera:' as an opener, which produced sentence fragments", () => {
    expect(buildRegisterPrompt("sv")).not.toContain("Att diskutera:");
    expect(registerReminder("sv")).not.toContain("Att diskutera:");
    for (const { after } of CLIENT_EXAMPLES) {
      expect(after).not.toContain("Att diskutera:");
    }
  });
});

describe("register — third round", () => {
  it("keeps only the client's own examples and forbids copying them", () => {
    expect(CLIENT_EXAMPLES).toHaveLength(3);
    expect(buildRegisterPrompt("sv")).toMatch(/never (re)?use|never copy/i);
    for (const { after } of CLIENT_EXAMPLES) {
      expect(after).not.toMatch(/piloten/);
    }
  });

  it("replaces the 'Ni kan vilja' calque", () => {
    expect(buildRegisterPrompt("sv")).not.toMatch(
      /Required openers[^\n]*Ni kan vilja/,
    );
    expect(buildRegisterPrompt("sv")).toContain(
      "Det kan vara värt att diskutera",
    );
  });

  it("flags the reviewer's residue: calques, boilerplate, reproach and disguised advice", () => {
    expect(terms("Ni har en human-centrerad praktik.", "sv")).toContain(
      "human-centrerad",
    );
    expect(terms("Inkludering hanteras som en eftertanke.", "sv")).toContain(
      "eftertanke",
    );
    expect(terms("Ni behöver adressera frågan.", "sv")).toContain("adressera");
    expect(
      terms("Era svar visar att ni har kommit en bit på väg.", "sv"),
    ).toContain("kommit en bit på väg");
    expect(terms("Det ger en hög grad av kontroll.", "sv")).toContain(
      "hög grad",
    );
    expect(terms("Ni har etablerat rutiner för test.", "sv")).toContain(
      "har etablerat",
    );
    expect(
      terms("Ni har svarat nej, trots att målgruppen är bred.", "sv"),
    ).toContain("trots att");
    expect(
      terms("Det kan ske till exempel genom att påminna företag.", "sv"),
    ).toContain("till exempel genom");
    expect(
      terms(
        "Era svar tyder på att ni har påbörjat ett arbete med klarspråk.",
        "sv",
      ),
    ).toContain("påbörjat ett arbete");
    expect(terms("Ni kan vilja diskutera detta.", "sv")).toContain(
      "ni kan vilja",
    );
  });
});

describe("register — fourth round (residue of the grounding review)", () => {
  it("flags the hedged grading and the disguised measures the third review found", () => {
    expect(
      terms("Principen är väl etablerad i ert initiativ.", "sv"),
    ).toContain("väl etablerad");
    expect(
      terms(
        "Era svar tyder på att ni har påbörjat ett systematiskt arbete.",
        "sv",
      ),
    ).toContain("påbörjat ett systematiskt arbete");
    expect(terms("Ni avstår från att samla in uppgifter.", "sv")).toContain(
      "avstår från att",
    );
    expect(
      terms("Det kan ske till exempel genom samarbete med andra.", "sv"),
    ).toContain("till exempel genom");
    expect(
      terms("Era svar visar att ni har en innovationsfunktion.", "sv"),
    ).toContain("era svar visar att ni har");
    expect(
      terms("Därmed blir slutsatsen att arbetet inte är känt.", "sv"),
    ).toContain("blir slutsatsen");
    expect(terms("Detta har stor betydelse för användarna.", "sv")).toContain(
      "stor betydelse",
    );
  });

  it("still accepts the client's rewrites and their own opener", () => {
    for (const { after } of CLIENT_EXAMPLES) {
      expect(lintText(after, "sv")).toEqual([]);
    }
    expect(
      lintText("Er självskattning visar att ni har en avsatt budget.", "sv"),
    ).toEqual([]);
  });
});

describe("lintText — attribution is the sanctioned form, not a fault", () => {
  // A reader round on 2026-09-16 measured what banning the attribution did:
  // clear misreports across five reports went 21 -> 69, because a [yes]
  // answer lost its hedge ("Ni har en avsatt budget") and a [no] was filed
  // under "det framgår inte av era svar". The phrase is required again.
  it("accepts the attribution openers in every locale", () => {
    expect(
      lintText("Ni har svarat att ni inte har en utpekad ägare.", "sv"),
    ).toEqual([]);
    expect(lintText("You have answered that you have no owner.", "en")).toEqual(
      [],
    );
    expect(lintText("Dere har svart at dere ikke har en eier.", "no")).toEqual(
      [],
    );
    expect(lintText("I har svaret, at I ikke har en ejer.", "da")).toEqual([]);
    expect(
      lintText("Era svar tyder på att ägarskapet är öppet.", "sv"),
    ).toEqual([]);
  });

  it("offers both openers in the prompt: one for a single answer, one for a reading across several", () => {
    const prompt = buildRegisterPrompt("sv");
    expect(prompt).toContain("Ni har svarat att");
    expect(prompt).toContain("Era svar tyder på att");
  });
});

describe("register — fifth round (residue of the fourth review)", () => {
  it("flags the fillers and the advice the fourth review found", () => {
    expect(
      terms("Det kan vara centralt att tydliggöra ägarskapet.", "sv"),
    ).toContain("vara centralt");
    expect(terms("Detta är särskilt viktigt för äldre.", "sv")).toContain(
      "särskilt viktig",
    );
    expect(terms("Ni har budget, vilket är en styrka.", "sv")).toContain(
      "en styrka",
    );
    expect(terms("Utan en sådan roll kan det bli svårt.", "sv")).toContain(
      "utan en sådan",
    );
    expect(
      terms("En fast budget skulle kunna ge förutsättningar.", "sv"),
    ).toContain("skulle kunna ge");
    expect(terms("Då behöver det finnas en tydlig process.", "sv")).toContain(
      "behöver det finnas",
    );
    expect(
      terms("Självskattningen frågar inte heller om juridisk kompetens.", "sv"),
    ).toContain("självskattningen frågar inte");
  });

  it("no longer offers 'central' as the replacement for 'kritisk'", () => {
    expect(registerReminder("sv")).not.toMatch(/use: central|→ central\b/);
    expect(buildRegisterPrompt("sv")).not.toMatch(/kritisk[^\n]*central\b/);
  });

  it("still accepts the client's rewrites", () => {
    for (const { after } of CLIENT_EXAMPLES) {
      expect(lintText(after, "sv")).toEqual([]);
    }
  });
});

describe("register — sixth round (residue of the sixth review)", () => {
  it("flags sentence fragments opening with 'Vilket', English 'deadlines', prescriptive 'krävs att' and 'hög ambitionsnivå'", () => {
    expect(terms("Vilket kan göra det svårt att följa upp.", "sv")).toContain(
      "Vilket",
    );
    expect(terms("Påminna företag om kommande deadlines.", "sv")).toContain(
      "deadlines",
    );
    expect(
      terms("För att detta ska fungera krävs att insikterna följs upp.", "sv"),
    ).toContain("krävs att");
    expect(terms("Era svar tyder på en hög ambitionsnivå.", "sv")).toContain(
      "hög ambition",
    );
  });

  it("flags advice dressed as an observation: 'Att göra X kan/skulle kunna …'", () => {
    expect(
      categories(
        "Att dela dessa resultat öppet kan stärka förutsägbarheten.",
        "sv",
      ),
    ).toContain("subject");
    expect(
      categories(
        "Att använda klarspråk och testa med förstagångsläsare skulle kunna underlätta.",
        "sv",
      ),
    ).toContain("subject");
    expect(
      lintText("Att ni har en avsatt budget framgår av observationerna.", "sv"),
    ).toEqual([]);
  });
});

describe("register — seventh round", () => {
  it("flags 'En sådan … kan/skulle kunna' advice, 'positivt' and 'är en förutsättning'", () => {
    expect(
      categories("En sådan funktion behöver inte vara en egen enhet.", "sv"),
    ).toContain("subject");
    expect(
      categories("En sådan struktur skulle kunna ge utrymme för test.", "sv"),
    ).toContain("subject");
    expect(
      terms("Ni testar med användare, vilket är positivt.", "sv"),
    ).toContain("positivt");
    expect(
      terms("Detta är en förutsättning för en sömlös upplevelse.", "sv"),
    ).toContain("är en förutsättning");
  });
});

describe("register — eighth round", () => {
  it("flags third-person advice and measure openers", () => {
    expect(
      categories(
        "Organisationen skulle kunna utforska hur tjänsten kan utvecklas.",
        "sv",
      ),
    ).toContain("subject");
    expect(
      terms(
        "Det kan handla om att identifiera vilken information som finns.",
        "sv",
      ),
    ).toContain("det kan handla om att");
    expect(terms("Detta är ett steg mot effektivitet.", "sv")).toContain(
      "ett steg mot",
    );
  });
});

describe("applyLiteralFixes", () => {
  it("replaces the double conditional and the banned opener, keeping the rest", () => {
    expect(
      applyLiteralFixes(
        "En fast budget skulle kunna ge utrymme för test. Ni kan vilja diskutera hur.",
        "sv",
      ),
    ).toBe(
      "En fast budget kan ge utrymme för test. Det kan vara värt att diskutera hur.",
    );
  });

  it("leaves text alone in a locale with no literal fixes", () => {
    const text = "A budget could give room for testing.";
    expect(applyLiteralFixes(text, "en")).toBe(text);
  });

  it("leaves what it cannot settle to the repair", () => {
    const text = "Detta är avgörande för arbetet.";
    expect(applyLiteralFixes(text, "sv")).toBe(text);
  });
});
