import { describe, expect, it } from "vitest";

import type { AnalysisSubmission } from "@/lib/effect/services/analysis-submission";
import {
  checkGrounding,
  describeFreeText,
  groundDraft,
  observationsFor,
  pruneUnfounded,
  withObservations,
} from "./analysis-grounding";

// A submission as FormService.buildAnalysisSubmission builds it, reduced to
// what the grounding code reads: the answer states and evidence sentences.
const q16 =
  "Ni har svarat ”Ja” på frågan ”Har organisationen inrättat en funktion för innovation?”";
const q17 =
  "Ni har svarat ”Tar avstånd” på påståendet ”Vi är datadrivna genom att använda relevant information.”";
const q19 = "Ni har inte besvarat frågan ”Arbetar ni med framtidsscenarier?”";
const q12 =
  "Ni har svarat ”Nej” på frågan ”Har ni byggt in mänskliga kontroller och användaråterkoppling för att identifiera var effektivisering och automatisering kan orsaka snedvridning och missgynna människor?”";
const q2 =
  "Ni har svarat ”Tar avstånd” på påståendet ”Det finns en tydligt definierad roll eller funktion med ansvar för hela användarresan över team och myndigheter.”";
const q3 =
  "Ni har svarat ”Tar avstånd” på påståendet ”Vi testar regelbundet våra meddelanden och vår kommunikation med verkliga användare för att säkerställa att budskapen förstås som avsett.”";
const q9 =
  "Ni har svarat ”Vi har inte definierat den rättsliga grunden, samtyckehanteringen eller kommunikationsansatsen.” på påståendet ”Vi har tillgång till den juridiska kompetens som krävs för att bedöma och hantera regulatoriska frågor.”";

const submission: AnalysisSubmission = {
  legend: "LEGEND",
  prompt: "",
  sections: [
    {
      sectionKey: "sections.context",
      title: "Om ditt initiativ",
      text: "",
      answers: [
        {
          id: "project-description",
          label: "Vad handlar ditt initiativ om?",
          state: "text",
          evidence: null,
        },
        {
          id: "target-audience",
          label: "Vem är tjänsten till för?",
          state: "not-answered",
          evidence: null,
        },
      ],
    },
    {
      sectionKey: "sections.prompt-1",
      title: "Sätt mänskliga behov i centrum",
      text: "",
      answers: [
        {
          id: "q1-budget-for-involvement",
          label: "Vi har avsatt budget.",
          state: "high",
          evidence:
            "Ni har svarat ”Instämmer” på påståendet ”Vi har avsatt budget.”",
        },
        {
          id: "q2-end-to-end-ownership",
          label:
            "Det finns en tydligt definierad roll eller funktion med ansvar för hela användarresan över team och myndigheter.",
          state: "low",
          evidence: q2,
        },
      ],
    },
    {
      sectionKey: "sections.prompt-2",
      title: "Kommunicera tydligt",
      text: "",
      answers: [
        {
          id: "q3-message-testing",
          label:
            "Vi testar regelbundet våra meddelanden och vår kommunikation med verkliga användare för att säkerställa att budskapen förstås som avsett.",
          state: "low",
          evidence: q3,
        },
      ],
    },
    {
      sectionKey: "sections.prompt-5",
      title: "Var effektiv och förutsägbar",
      text: "",
      answers: [
        {
          id: "q12-human-checks",
          label:
            "Har ni byggt in mänskliga kontroller och användaråterkoppling för att identifiera var effektivisering och automatisering kan orsaka snedvridning och missgynna människor?",
          state: "no",
          evidence: q12,
        },
        {
          id: "q11-upfront-transparency",
          label: "Användaren kan enkelt se stegen.",
          state: "neutral",
          evidence:
            "Ni har svarat ”Varken instämmer eller tar avstånd” på påståendet ”Användaren kan enkelt se stegen.”",
        },
      ],
    },
    {
      sectionKey: "sections.prompt-4",
      title: "Fråga en gång och återanvänd",
      text: "",
      answers: [
        {
          id: "q9-legal-competence",
          label:
            "Vi har tillgång till den juridiska kompetens som krävs för att bedöma och hantera regulatoriska frågor.",
          state: "choice",
          evidence: q9,
        },
      ],
    },
    {
      sectionKey: "sections.prompt-7",
      title: "Tänk framåt och arbeta proaktivt",
      text: "",
      answers: [
        {
          id: "q16-innovation-function",
          label: "Har organisationen inrättat en funktion för innovation?",
          state: "yes",
          evidence: q16,
        },
        {
          id: "q17-data-driven-decisions",
          label: "Vi är datadrivna genom att använda relevant information.",
          state: "low",
          evidence: q17,
        },
        {
          id: "q19-future-scenarios",
          label: "Arbetar ni med framtidsscenarier?",
          state: "not-answered",
          evidence: q19,
        },
      ],
    },
  ],
};

const area = (areaNumber: number, summary: string) => ({
  areaName: "x",
  areaNumber,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 40,
  summary,
  recommendations: [],
  basedOn: [],
});

describe("observationsFor", () => {
  it("quotes every option question of the principle, answered or blank, in form order", () => {
    expect(observationsFor(submission, "sections.prompt-7")).toEqual([
      q16,
      q17,
      q19,
    ]);
  });

  it("returns nothing for free-text-only sections, unknown sections and missing submissions", () => {
    expect(observationsFor(submission, "sections.context")).toEqual([]);
    expect(observationsFor(submission, "sections.prompt-3")).toEqual([]);
    expect(observationsFor(undefined, "sections.prompt-7")).toEqual([]);
  });
});

describe("withObservations", () => {
  it("fills keyObservations of each area from its principle's answers, by area number", () => {
    const areas = withObservations(
      [area(5, "Era svar …"), area(7, "Era svar …")],
      submission,
    );
    expect(areas[0].keyObservations).toEqual([
      q12,
      "Ni har svarat ”Varken instämmer eller tar avstånd” på påståendet ”Användaren kan enkelt se stegen.”",
    ]);
    expect(areas[1].keyObservations).toEqual([q16, q17, q19]);
    expect(areas[1].summary).toBe("Era svar …");
  });

  it("leaves keyObservations empty without a submission", () => {
    expect(
      withObservations([area(7, "…")], undefined)[0].keyObservations,
    ).toEqual([]);
  });
});

describe("checkGrounding — a 'no' is not 'not shown'", () => {
  it("flags 'framgår inte av era svar' in a principle summary when every question of that principle was answered", () => {
    const findings = checkGrounding(
      [area(5, "Det framgår inte av era svar om ni har mänskliga kontroller.")],
      submission,
      "sv",
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      category: "grounding",
      term: "framgår inte av era svar",
      path: "[0].summary",
    });
    expect(findings[0].note).toContain("q12-human-checks: no");
    // The note carries the sentence the rewrite may use.
    expect(findings[0].note).toContain(q12);
  });

  it("catches the other word order, 'framgår det inte av era svar', about a neutral answer", () => {
    const findings = checkGrounding(
      [
        {
          ...area(
            5,
            "Samtidigt framgår det inte av era svar om användaren enkelt kan se stegen i förväg.",
          ),
          recommendations: [],
        },
      ],
      submission,
      "sv",
    );
    expect(findings.map((f) => f.term)).toEqual([
      "framgår det inte av era svar",
    ]);
  });

  it("accepts 'framgår inte' as an open question where every cited answer is positive", () => {
    expect(
      checkGrounding(
        [
          area(
            1,
            "Ni har svarat att budget finns. Det framgår inte av era svar hur den används.",
          ),
        ],
        submission,
        "sv",
      ),
    ).toEqual([]);
  });

  it("accepts 'framgår inte' about a point that rests only on free text", () => {
    const draft = [
      {
        ...area(1, "Era svar …"),
        recommendations: [
          {
            title: "Vem …?",
            description:
              "Det framgår inte av era svar om det finns en fast struktur.",
            basedOn: ["project-description"],
          },
        ],
      },
    ];
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });

  it("accepts the same sentence when the principle has a question left blank", () => {
    expect(
      checkGrounding(
        [area(7, "Det framgår inte av era svar om ni arbetar med scenarier.")],
        submission,
        "sv",
      ),
    ).toEqual([]);
  });

  it("scopes a discussion point to its own basedOn", () => {
    const draft = [
      {
        ...area(7, "Era svar …"),
        recommendations: [
          {
            title: "Hur …?",
            description:
              "Det framgår inte av era svar om ni är datadrivna och använder relevant information.",
            basedOn: ["q17-data-driven-decisions"],
          },
          {
            title: "Vem …?",
            description: "Det framgår inte av era svar om scenarier används.",
            basedOn: ["q19-future-scenarios"],
          },
        ],
      },
    ];
    expect(checkGrounding(draft, submission, "sv").map((f) => f.path)).toEqual([
      "[0].recommendations[0].description",
    ]);
  });

  it("never checks the code-written observations", () => {
    const draft = [{ ...area(5, "Era svar …"), keyObservations: [q19] }];
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });
});

describe("checkGrounding — 'ni har svarat att' needs a chosen answer", () => {
  it("flags an attribution that rests only on free text", () => {
    const draft = {
      assessmentSummary: {
        keyStrengths: [
          {
            text: "Ni har svarat att uppgifter hämtas från andra myndigheter.",
            basedOn: ["project-description"],
          },
        ],
        keyGaps: [],
      },
    };
    const findings = checkGrounding(draft, submission, "sv");
    expect(findings).toHaveLength(1);
    expect(findings[0].path).toBe("assessmentSummary.keyStrengths[0].text");
    expect(findings[0].term).toBe("har svarat att");
    expect(findings[0].note).toContain("project-description: text");
  });

  it("accepts an attribution resting on a chosen option, including don't know", () => {
    const draft = {
      keyStrengths: [
        {
          text: "Ni har svarat att ni har en innovationsfunktion.",
          basedOn: ["q16-innovation-function"],
        },
      ],
    };
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });

  it("falls back to the whole submission for strings outside any basedOn or principle", () => {
    const draft = {
      overallRecommendation:
        "Det framgår inte av era svar vem som äger frågan.",
    };
    // target-audience and q19 are blank, so the whole-form scope allows it.
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
    expect(checkGrounding(draft, undefined, "sv")).toEqual([]);
  });

  it("uses the English phrases for English reports", () => {
    const findings = checkGrounding(
      {
        text: "You answered that you work with scenarios.",
        basedOn: ["q19-future-scenarios"],
      },
      submission,
      "en",
    );
    expect(findings.map((f) => f.term)).toEqual(["You answered"]);
  });
});

describe("describeFreeText — attribution to free text is rephrased in code", () => {
  it("turns 'Ni har svarat att' into 'Ni beskriver att' where the string rests only on free text", () => {
    const draft = {
      keyStrengths: [
        {
          text: "Ni har svarat att initiativet bygger på scenarioplanering, och ni har svarat att utskicken förklaras.",
          basedOn: ["project-description"],
        },
        {
          text: "Ni har svarat att ni har en innovationsfunktion.",
          basedOn: ["q16-innovation-function"],
        },
      ],
    };
    const result = describeFreeText(draft, submission, "sv");
    expect(result.keyStrengths[0].text).toBe(
      "Ni beskriver att initiativet bygger på scenarioplanering, och ni beskriver att utskicken förklaras.",
    );
    expect(result.keyStrengths[1].text).toBe(
      "Ni har svarat att ni har en innovationsfunktion.",
    );
    // The input is not mutated.
    expect(draft.keyStrengths[0].text).toMatch(/^Ni har svarat/);
    // Nothing is left for the model to repair.
    expect(checkGrounding(result, submission, "sv")).toEqual([]);
  });

  it("leaves an attribution that rests on a blank question for the repair", () => {
    const draft = {
      keyStrengths: [
        {
          text: "Ni har svarat att ni arbetar med scenarier.",
          basedOn: ["q19-future-scenarios"],
        },
      ],
    };
    expect(describeFreeText(draft, submission, "sv")).toEqual(draft);
    expect(checkGrounding(draft, submission, "sv").map((f) => f.term)).toEqual([
      "har svarat att",
    ]);
  });

  it("uses the English phrasing for English reports", () => {
    const draft = {
      text: "You answered that the pilot uses scenarios.",
      basedOn: ["project-description"],
    };
    expect(describeFreeText(draft, submission, "en").text).toBe(
      "You describe that the pilot uses scenarios.",
    );
  });
});

describe("checkGrounding — 'not shown' is a misreport only when it is about the answered question", () => {
  it("does not flag an open question about something the principle's questions do not ask", () => {
    // q12 (no) asks about human checks; the sentence asks how insights are used.
    expect(
      checkGrounding(
        [
          area(
            5,
            "Det framgår inte av era svar hur insikterna omsätts i praktiken.",
          ),
        ],
        submission,
        "sv",
      ),
    ).toEqual([]);
  });

  it("flags it when the clause shares its words with a question answered no or neutral", () => {
    const findings = checkGrounding(
      [
        area(
          5,
          "Det framgår inte av era svar om ni har byggt in mänskliga kontroller i tjänsten.",
        ),
      ],
      submission,
      "sv",
    );
    expect(findings.map((f) => f.term)).toEqual(["framgår inte av era svar"]);
    expect(findings[0].fix).toBe(q12);
  });
});

describe("groundDraft — code replaces a misreport with the answer's own sentence", () => {
  it("replaces the 'not shown' sentence about a no-answer with the evidence sentence, keeping the rest", () => {
    const draft = [
      area(
        5,
        "Era svar tyder på en blandad bild. Det framgår inte av era svar om ni har byggt in mänskliga kontroller i tjänsten. Det kan vara värt att diskutera ansvaret.",
      ),
    ];
    const result = groundDraft(draft, submission, "sv");
    expect(result[0].summary).toBe(
      `Era svar tyder på en blandad bild. ${q12} Det kan vara värt att diskutera ansvaret.`,
    );
    expect(checkGrounding(result, submission, "sv")).toEqual([]);
    // The input is not mutated.
    expect(draft[0].summary).toMatch(/framgår inte/);
  });

  it("also rephrases free-text attribution, and leaves honest sentences alone", () => {
    const draft = [
      {
        ...area(1, "Det framgår inte av era svar hur budgeten används."),
        recommendations: [
          {
            title: "Vem …?",
            description: "Ni har svarat att initiativet är en pilot.",
            basedOn: ["project-description"],
          },
        ],
      },
    ];
    const result = groundDraft(draft, submission, "sv");
    expect(result[0].summary).toBe(
      "Det framgår inte av era svar hur budgeten används.",
    );
    expect(result[0].recommendations[0].description).toBe(
      "Ni beskriver att initiativet är en pilot.",
    );
  });

  it("returns the draft unchanged without a submission", () => {
    const draft = [
      area(5, "Det framgår inte av era svar om kontroller finns."),
    ];
    expect(groundDraft(draft, undefined, "sv")).toBe(draft);
  });
});

describe("groundDraft — a neutral or skipped answer reported as a negation", () => {
  it("replaces 'Ni har svarat att ni inte …' about a neutral question with the answer's own sentence", () => {
    const draft = [
      area(
        5,
        "Era svar ger en blandad bild. Ni har svarat att användaren inte enkelt kan se stegen i förväg. Det kan vara värt att diskutera ansvaret.",
      ),
    ];
    const result = groundDraft(draft, submission, "sv");
    expect(result[0].summary).toBe(
      "Era svar ger en blandad bild. Ni har svarat ”Varken instämmer eller tar avstånd” på påståendet ”Användaren kan enkelt se stegen.” Det kan vara värt att diskutera ansvaret.",
    );
  });

  it("leaves a negation that reports a real 'no' alone", () => {
    const draft = [
      area(5, "Ni har svarat att ni inte har byggt in mänskliga kontroller."),
    ];
    expect(groundDraft(draft, submission, "sv")).toEqual(draft);
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });

  it("keeps a neutral answer reported as neutral, in a grammatical clause", () => {
    const draft = [
      area(
        5,
        "Ni har svarat varken instämmer eller tar avstånd på om användaren enkelt kan se stegen.",
      ),
    ];
    // The state it reports is right, so nothing is replaced; only the missing
    // "att ni" is supplied (an independent Swedish reader called the bare
    // form ungrammatical).
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      "Ni har svarat att ni varken instämmer eller tar avstånd på om användaren enkelt kan se stegen.",
    );
  });
});

describe("groundDraft — the closing paragraph never attributes its synthesis", () => {
  it("turns 'Ni har svarat att' into 'Era svar tyder på att' in overallRecommendation only", () => {
    const draft = {
      assessmentSummary: {
        overallRecommendation:
          "Ni har svarat att ni utvecklar en e-tjänst, men att flera aspekter ännu inte är förankrade. Det kan vara värt att börja där.",
        keyStrengths: [
          {
            text: "Ni har svarat att ni har en innovationsfunktion.",
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    };
    const result = groundDraft(draft, submission, "sv");
    expect(result.assessmentSummary.overallRecommendation).toMatch(
      /^Era svar tyder på att ni utvecklar en e-tjänst/,
    );
    expect(result.assessmentSummary.keyStrengths[0].text).toBe(
      "Ni har svarat att ni har en innovationsfunktion.",
    );
  });
});

describe("checkGrounding — groups the respondents never mentioned", () => {
  const withText: AnalysisSubmission = {
    ...submission,
    sections: [
      {
        ...submission.sections[0],
        text: "### Om ditt initiativ\n- [target-audience] Vem är tjänsten till för?\n  Answer: Företag som söker tillstånd, och deras ombud.",
      },
      ...submission.sections.slice(1),
    ],
  };

  it("flags a group that appears nowhere in the submission", () => {
    const findings = checkGrounding(
      [
        area(
          1,
          "Det kan vara värt att diskutera hur personer med funktionsnedsättning eller äldre nås.",
        ),
      ],
      withText,
      "sv",
    );
    expect(findings.map((f) => f.term).sort()).toEqual([
      "funktionsnedsättning",
      "äldre",
    ]);
    expect(findings[0].note).toMatch(/never mention/i);
  });

  it("accepts a group the respondents named themselves", () => {
    expect(
      checkGrounding(
        [
          area(
            1,
            "Era svar tyder på att tjänsten främst riktar sig till företag och deras ombud.",
          ),
        ],
        withText,
        "sv",
      ),
    ).toEqual([]);
  });
});

describe("groundDraft — punctuation after a quoted question", () => {
  it("adds no full stop after a sentence that ends in ?”", () => {
    const draft = [
      area(
        5,
        "Det framgår inte av era svar om ni har byggt in mänskliga kontroller. Nästa mening.",
      ),
    ];
    const result = groundDraft(draft, submission, "sv");
    expect(result[0].summary).toBe(`${q12} Nästa mening.`);
    expect(result[0].summary).not.toContain("?”.");
  });
});

describe("groundDraft — attribution in a principle whose questions are all blank", () => {
  it("turns an attribution that matches no question into 'Era svar tyder på att' when nothing in scope was chosen", () => {
    // Principle 3 has no questions in this fixture: an attribution there can
    // only rest on the description.
    const draft = [
      area(
        3,
        "Ni har svarat att varje utskick förklarar varför personen kontaktas.",
      ),
    ];
    const result = groundDraft(draft, submission, "sv");
    expect(result[0].summary).toBe(
      "Era svar tyder på att varje utskick förklarar varför personen kontaktas.",
    );
    expect(checkGrounding(result, submission, "sv")).toEqual([]);
  });
});

describe("checkGrounding — a correct report of an answer cited under the wrong id", () => {
  it("does not flag 'Ni har svarat att ni inte har byggt in mänskliga kontroller' when a chosen answer anywhere in the submission is about that", () => {
    const draft = {
      keyGaps: [
        {
          text: "Ni har svarat att ni inte har byggt in mänskliga kontroller.",
          basedOn: ["project-description"],
        },
      ],
    };
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
    // …and it is not rephrased as a description either.
    expect(groundDraft(draft, submission, "sv")).toEqual(draft);
  });

  it("still flags an attribution that matches no chosen answer at all", () => {
    const draft = {
      keyGaps: [
        {
          text: "Ni har svarat att ni arbetar med att sätta mänskliga behov i centrum.",
          basedOn: ["q19-future-scenarios"],
        },
      ],
    };
    expect(checkGrounding(draft, submission, "sv").map((f) => f.term)).toEqual([
      "har svarat att",
    ]);
  });
});

describe("groundDraft — one consistency rule: the claimed state must match the answer", () => {
  it("replaces a negative claim about a blank question with the blank sentence", () => {
    const draft = [
      area(
        7,
        "Era svar visar att ni inte arbetar med framtidsscenarier i dag.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q19);
  });

  it("replaces an invented neutral answer about a blank question", () => {
    const draft = [
      area(
        7,
        "Ni har svarat varken instämmer eller tar avstånd på om ni arbetar med framtidsscenarier.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q19);
  });

  it("replaces 'framgår inte' about an answer whose content sits in the chosen option text", () => {
    const draft = [
      area(
        4,
        "Det framgår inte av era svar hur den rättsliga grunden för dataåteranvändning är definierad.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q9);
  });

  it("replaces 'framgår inte' about a question answered yes", () => {
    const draft = [
      area(
        7,
        "Det framgår inte av era svar om organisationen har inrättat en funktion för innovation.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q16);
  });

  it("leaves a code-written quoted answer alone even though it contains 'inte'", () => {
    const draft = [
      area(
        4,
        `Era svar ger en blandad bild. ${q9} Det kan vara värt att diskutera ansvaret.`,
      ),
    ];
    expect(groundDraft(draft, submission, "sv")).toEqual(draft);
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });

  it("does not match a long generic clause to an unrelated question", () => {
    const draft = [
      area(
        6,
        "Det framgår inte av era svar hur organisationen möjliggör att andra grupper än företag nås av tjänsten.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")).toEqual(draft);
  });

  it("turns an attribution that matches no question into 'Era svar tyder på att' anywhere, not only in the closing paragraph", () => {
    const draft = [
      area(
        1,
        "Ni har svarat att ni arbetar med att sätta mänskliga behov i centrum för er e-tjänst.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      "Era svar tyder på att ni arbetar med att sätta mänskliga behov i centrum för er e-tjänst.",
    );
  });

  it("keeps a short attribution that does match a chosen answer", () => {
    const draft = [area(7, "Ni har svarat att ni har en innovationsfunktion.")];
    expect(groundDraft(draft, submission, "sv")).toEqual(draft);
  });
});

describe("groundDraft — the sentences the sixth review found", () => {
  it("matches a misreport despite its consequence tail", () => {
    const draft = [
      area(
        2,
        "Samtidigt framgår det inte av era svar om ni regelbundet testar kommunikationen i verkliga sammanhang med faktiska användare, vilket kan göra det svårare att upptäcka missförstånd eller otydligheter som uppstår i praktiken.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q3);
  });

  it("splits a compound 'framgår inte om X eller Y' and replaces it with both answers", () => {
    const draft = [
      area(
        1,
        "Det framgår inte av era svar om det finns en fast budget eller tydligt ansvar för hela användarresan, vilket kan göra det svårare att hantera behoven över tid.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      `Ni har svarat ”Instämmer” på påståendet ”Vi har avsatt budget.” ${q2}`,
    );
  });

  it("never replaces a discussion point's title, but still reports it", () => {
    const draft = [
      {
        ...area(5, "Era svar …"),
        recommendations: [
          {
            title:
              "Det framgår inte av era svar om ni har byggt in mänskliga kontroller",
            description: "Era svar lämnar frågan öppen.",
            basedOn: ["q12-human-checks"],
          },
        ],
      },
    ];
    expect(groundDraft(draft, submission, "sv")).toEqual(draft);
    expect(checkGrounding(draft, submission, "sv").map((f) => f.path)).toEqual([
      "[0].recommendations[0].title",
    ]);
  });

  it("deletes a misreport whose answer is already quoted in the same text instead of quoting it twice", () => {
    const draft = [
      area(
        5,
        `${q12} Det framgår inte av era svar om ni har byggt in mänskliga kontroller. Nästa mening.`,
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      `${q12} Nästa mening.`,
    );
  });

  it("replaces 'Självskattningen frågar inte om X' when the form does ask X", () => {
    const draft = [
      area(
        5,
        "Självskattningen frågar inte om ni har byggt in mänskliga kontroller.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q12);
  });

  it("rewords 'Självskattningen frågar inte om …' about something the form does not ask as what the answers do not show", () => {
    const draft = [
      area(
        5,
        "Självskattningen frågar inte om hur data delas mellan myndigheter.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      "Det framgår inte av era svar om hur data delas mellan myndigheter.",
    );
  });
});

describe("groundDraft — the two leftovers of round twelve", () => {
  it("turns 'Självskattningen frågar inte om X' about no identifiable question into the sanctioned 'framgår inte' phrasing", () => {
    const draft = [
      area(
        5,
        "Självskattningen frågar inte om de tre aspekterna av principen, och självskattningen frågar inte hur ni följer upp dem.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      "Det framgår inte av era svar om de tre aspekterna av principen, och det framgår inte av era svar hur ni följer upp dem.",
    );
  });

  it("accepts a wording variant of a group the respondents named themselves", () => {
    const withText: AnalysisSubmission = {
      ...submission,
      sections: [
        {
          ...submission.sections[0],
          text: "### Om ditt initiativ\n- [target-audience] Vem är tjänsten till för?\n  Answer: Invånare med nedsatt digital vana och anhöriga som sköter ärenden.",
        },
        ...submission.sections.slice(1),
      ],
    };
    expect(
      checkGrounding(
        [
          area(
            8,
            "Det kan vara värt att diskutera hur personer med begränsad digital vana nås.",
          ),
        ],
        withText,
        "sv",
      ),
    ).toEqual([]);
  });
});

describe("groundDraft — the seventh review's survivors", () => {
  it("sees a shared word inside a Swedish compound (återkoppling in användaråterkoppling)", () => {
    const draft = [
      area(
        5,
        "Samtidigt framgår det inte hur ni samlar in och använder återkoppling för att identifiera problem som automatisering kan skapa, särskilt för vissa grupper.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q12);
  });

  it("reads past a dash parenthetical to the claim, and 'intressenter' as the respondents' groups", () => {
    const withStakeholders: AnalysisSubmission = {
      ...submission,
      sections: [
        ...submission.sections,
        {
          sectionKey: "sections.prompt-6",
          title: "Säkerställ inkludering",
          text: "",
          answers: [
            {
              id: "q14-stakeholder-cooperation",
              label:
                "Samarbetar ni med och involverar ni löpande relevanta intressenter?",
              state: "yes",
              evidence:
                "Ni har svarat ”Ja” på frågan ”Samarbetar ni med och involverar ni löpande relevanta intressenter?”",
            },
          ],
        },
      ],
    };
    const draft = [
      area(
        6,
        "Era svar tyder på att tjänsten främst riktar sig till företag. Det framgår inte av era svar om andra berörda grupper – exempelvis enskilda näringsidkare – har identifierats och involverats.",
      ),
    ];
    expect(groundDraft(draft, withStakeholders, "sv")[0].summary).toBe(
      "Era svar tyder på att tjänsten främst riktar sig till företag. Ni har svarat ”Ja” på frågan ”Samarbetar ni med och involverar ni löpande relevanta intressenter?”",
    );
  });

  it("treats 'varken X eller Y' as a negation, not as the neutral wording", () => {
    const draft = [
      area(
        5,
        "Ni har svarat att användarna varken enkelt kan se eller förstå stegen i förväg.",
      ),
    ];
    // q11 is neutral: a negated report of it is a misreport.
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      "Ni har svarat ”Varken instämmer eller tar avstånd” på påståendet ”Användaren kan enkelt se stegen.”",
    );
  });

  it("deletes, rather than quotes, a misreport inside a discussion point about a different question", () => {
    const draft = [
      {
        ...area(4, "Era svar …"),
        recommendations: [
          {
            title: "Vad skulle krävas för att återanvända mer data?",
            description:
              "Era svar tyder på att ni återanvänder data i stor utsträckning. Det framgår inte av era svar om ni har byggt in mänskliga kontroller. Vad skulle krävas för att sprida arbetssättet?",
            basedOn: ["q9-legal-competence"],
          },
        ],
      },
    ];
    expect(
      groundDraft(draft, submission, "sv")[0].recommendations[0].description,
    ).toBe(
      "Era svar tyder på att ni återanvänder data i stor utsträckning. Vad skulle krävas för att sprida arbetssättet?",
    );
  });

  it("inserts at most one quoted answer per text and deletes further misreports", () => {
    const draft = [
      area(
        5,
        "Det framgår inte av era svar om ni har byggt in mänskliga kontroller. Det framgår inte heller av era svar om användaren enkelt kan se stegen. Det kan vara värt att diskutera ansvaret.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      `${q12} Det kan vara värt att diskutera ansvaret.`,
    );
  });
});

describe("checkGrounding — a point whose title is a question the respondents answered", () => {
  it("reports the title so the repair can ask something the answer leaves open", () => {
    const draft = [
      {
        ...area(5, "Era svar …"),
        recommendations: [
          {
            title: "Har ni byggt in mänskliga kontroller?",
            description: "Era svar lämnar frågan öppen.",
            basedOn: ["q12-human-checks"],
          },
        ],
      },
    ];
    const findings = checkGrounding(draft, submission, "sv");
    expect(findings.map((f) => f.path)).toEqual([
      "[0].recommendations[0].title",
    ]);
    expect(findings[0].note).toMatch(/answered/);
  });
});

describe("checkGrounding — a title about a 'Vet inte' answer is an open question, not a re-ask", () => {
  it("does not flag a title that asks what a skipped answer leaves open", () => {
    const skipped: AnalysisSubmission = {
      ...submission,
      sections: submission.sections.map((s) => ({
        ...s,
        answers: s.answers.map((a) =>
          a.id === "q19-future-scenarios"
            ? {
                ...a,
                state: "skipped" as const,
                evidence:
                  "Ni har svarat ”Vet inte” på frågan ”Arbetar ni med framtidsscenarier?”",
              }
            : a,
        ),
      })),
    };
    const draft = [
      {
        ...area(7, "Era svar …"),
        recommendations: [
          {
            title:
              "Vilka framtidsscenarier arbetar ni med, och vem hos er äger frågan?",
            description: "Era svar lämnar frågan öppen.",
            basedOn: ["q19-future-scenarios"],
          },
        ],
      },
    ];
    expect(checkGrounding(draft, skipped, "sv")).toEqual([]);
  });
});

describe("checkGrounding — only a yes/no re-ask of an answered question is flagged as a title", () => {
  it("accepts a 'Vad skulle krävas …' title built on an answered statement", () => {
    const draft = [
      {
        ...area(5, "Era svar …"),
        recommendations: [
          {
            title:
              "Vad skulle krävas för att ni ska kunna bygga in mänskliga kontroller och användaråterkoppling som identifierar var automatisering kan orsaka snedvridning?",
            description:
              "Ni har svarat att ni inte har byggt in mänskliga kontroller.",
            basedOn: ["q12-human-checks"],
          },
        ],
      },
    ];
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });
});

describe("groundDraft — advice sentences inside a point are removed", () => {
  it("drops 'Att göra X kan …', 'En sådan … skulle kunna …' and 'Utan sådana … kan …' sentences, keeping the rest", () => {
    const draft = [
      {
        ...area(5, "Era svar …"),
        recommendations: [
          {
            title: "Vem hos er äger frågan om mänskliga kontroller?",
            description:
              "Ni har svarat att ni inte har byggt in mänskliga kontroller. Att bygga in mekanismer för att upptäcka sådana risker kan göra tjänsten tryggare. En sådan rutin skulle kunna bidra till förtroendet. Utan sådana insikter kan det bli svårare att följa upp. Det kan vara värt att diskutera vem som äger frågan.",
            basedOn: ["q12-human-checks"],
          },
        ],
      },
    ];
    expect(
      groundDraft(draft, submission, "sv")[0].recommendations[0].description,
    ).toBe(
      "Ni har svarat att ni inte har byggt in mänskliga kontroller. Det kan vara värt att diskutera vem som äger frågan.",
    );
  });

  it("never empties a text", () => {
    const draft = [
      {
        ...area(5, "Era svar …"),
        recommendations: [
          {
            title: "Vem hos er äger frågan?",
            description: "En sådan rutin skulle kunna bidra till förtroendet.",
            basedOn: ["q12-human-checks"],
          },
        ],
      },
    ];
    expect(groundDraft(draft, submission, "sv")).toEqual(draft);
  });
});

describe("checkGrounding — an open question in a title is not a claim", () => {
  it("does not read 'inte' inside a 'Vad skulle behövas …' title as a misreport, though the same sentence in a body is one", () => {
    const sentence =
      "Vad skulle behövas för att ni inte ska behöva inrätta en funktion för innovation?";
    const asTitle = [
      {
        ...area(7, "Era svar …"),
        recommendations: [
          {
            title: sentence,
            description: "Era svar lämnar frågan öppen.",
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    expect(checkGrounding(asTitle, submission, "sv")).toEqual([]);
    const asBody = [
      {
        ...area(7, "Era svar …"),
        recommendations: [
          {
            title: "Vem hos er äger frågan?",
            description: sentence,
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    expect(checkGrounding(asBody, submission, "sv").map((f) => f.path)).toEqual(
      ["[0].recommendations[0].description"],
    );
  });
});

describe("groundDraft — the eighth review's survivors", () => {
  it("matches an 'om …' claim on one distinctive word when the clause is short", () => {
    const draft = [
      area(
        5,
        "Det framgår inte av era svar om ni mäter eller analyserar snedvridning i tjänsten.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q12);
  });

  it("resolves a tie between questions in different states when the claim disagrees with all of them, preferring the principle's own question", () => {
    // "funktion" appears in q16 (yes, principle 7) and q2 (low, principle 1).
    const draft = [
      area(1, "Det framgår inte av era svar om det finns en funktion."),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q2);
  });

  it("leaves 'Era svar täcker inte de frågor som …' as it is: correct Swedish for a blank principle", () => {
    const draft = [
      area(
        3,
        "Era svar täcker inte de frågor som handlar om en sömlös upplevelse.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")).toEqual(draft);
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });

  it("deletes a misreport whose answer the text already reports correctly, instead of quoting it", () => {
    const draft = [
      area(
        5,
        "Ni har svarat att ni inte har byggt in mänskliga kontroller. Det framgår inte av era svar om ni har mänskliga kontroller. Det kan vara värt att diskutera ansvaret.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      "Ni har svarat att ni inte har byggt in mänskliga kontroller. Det kan vara värt att diskutera ansvaret.",
    );
  });

  it("removes the consequence sentence that hung on a replaced misreport", () => {
    const draft = [
      area(
        5,
        "Det framgår inte av era svar om ni har byggt in mänskliga kontroller. Detta kan göra det svårt att upptäcka snedvridning. Det kan vara värt att diskutera ansvaret.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      `${q12} Det kan vara värt att diskutera ansvaret.`,
    );
  });
});

describe("checkGrounding — invented group in any wording", () => {
  it("flags 'företag med funktionsnedsättning' when the submission never mentions disabilities", () => {
    const findings = checkGrounding(
      [
        area(
          8,
          "Hur kan informationen göras tillgänglig för företag med funktionsnedsättning?",
        ),
      ],
      submission,
      "sv",
    );
    expect(findings.map((f) => f.term)).toEqual(["funktionsnedsättning"]);
  });
});

describe("groundDraft — what code removes never leaves an empty or unfounded text", () => {
  it("falls back to the point's own answers rather than deleting its whole description", () => {
    const draft = [
      {
        ...area(7, "Era svar tyder på att ni arbetar med framsyn."),
        recommendations: [
          {
            title: "Vem hos er följer upp innovationsarbetet?",
            // The only sentence misreports a question of another principle,
            // so no quote of it belongs here and code deletes it.
            description:
              "Det framgår inte av era svar om ni har byggt in mänskliga kontroller.",
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    const result = groundDraft(draft, submission, "sv");
    expect(result[0].recommendations[0].description).toBe(q16);
  });

  it("cuts the consequence hung on a sentence about a question left blank", () => {
    const draft = [
      area(
        7,
        "Det framgår inte av era svar om ni arbetar med framtidsscenarier, vilket kan göra det svårare att förbereda tjänsten för förändringar.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      "Det framgår inte av era svar om ni arbetar med framtidsscenarier.",
    );
  });

  it("prunes an aphorism about what is missing, whatever noun follows 'utan'", () => {
    const draft = [
      {
        ...area(7, "Era svar tyder på att ni arbetar med framsyn."),
        recommendations: [
          {
            title: "Hur ser ni på mandatet för innovationsarbetet?",
            description:
              "Utan tydliga mandat eller resurser kan innovationsarbete bli svårt att förankra i ordinarie verksamhet. Det kan vara värt att diskutera hur ni ser på mandatfrågan.",
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    expect(
      groundDraft(draft, submission, "sv")[0].recommendations[0].description,
    ).toBe("Det kan vara värt att diskutera hur ni ser på mandatfrågan.");
  });
});

describe("checkGrounding — a discussion point that only requotes an answer", () => {
  it("flags a description that says nothing the observations do not already say", () => {
    const draft = [
      {
        ...area(7, "Era svar tyder på att ni arbetar med framsyn."),
        recommendations: [
          {
            title: "Vem hos er följer upp innovationsarbetet?",
            description: q16,
            basedOn: ["q16-innovation-function"],
          },
          {
            title: "Hur ser ni på uppföljningen?",
            description: `${q16} Det kan vara värt att diskutera hur uppföljningen skulle kunna organiseras.`,
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    const findings = checkGrounding(draft, submission, "sv");
    expect(findings.map((f) => `${f.path ?? "?"} ${f.term}`)).toEqual([
      "[0].recommendations[0].description quoted answer only",
    ]);
  });
});

describe("checkGrounding — an absence the answers do not establish", () => {
  it("flags a sentence that says something is missing without any question behind it", () => {
    const draft = [
      area(
        7,
        "Ägandet av innovationsarbetet verkar inte vara tydligt förankrat i verksamheten.",
      ),
    ];
    const findings = checkGrounding(draft, submission, "sv");
    expect(findings.map((f) => f.term)).toEqual(["unfounded absence"]);
  });

  it("leaves a negation inside the consequence of a reported answer alone", () => {
    const draft = [
      {
        ...area(7, "Era svar tyder på att ni arbetar med framsyn."),
        recommendations: [
          {
            title: "Hur följer ni upp innovationsarbetet?",
            description: `${q16} Det kan göra det lättare att pröva nya arbetssätt, vilket kan innebära att behov inte förbises.`,
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });

  it("leaves an open question alone, and a negation that reports an answer", () => {
    const draft = [
      {
        ...area(
          5,
          "Ni har svarat att ni inte har byggt in mänskliga kontroller.",
        ),
        recommendations: [
          {
            title:
              "Vad skulle krävas för att inte fler grupper hamnar utanför?",
            description:
              "Det kan vara värt att diskutera hur ni ser på uppföljningen.",
            basedOn: ["q12-human-checks"],
          },
        ],
      },
    ];
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });
});

describe("pruneUnfounded — what the repair could not fix does not ship", () => {
  it("removes an unfounded absence sentence, keeping the rest of the text", () => {
    const draft = [
      {
        ...area(7, "Era svar tyder på att ni arbetar med framsyn."),
        recommendations: [
          {
            title: "Hur följer ni upp innovationsarbetet?",
            description:
              "Arbetet verkar inte vara förankrat i ordinarie verksamhet. Det kan vara värt att diskutera hur uppföljningen skulle kunna organiseras.",
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    const result = pruneUnfounded(draft, submission, "sv");
    expect(result[0].recommendations[0].description).toBe(
      "Det kan vara värt att diskutera hur uppföljningen skulle kunna organiseras.",
    );
  });

  it("keeps the sentence when it is all the text has, and leaves titles alone", () => {
    const draft = [
      {
        ...area(
          7,
          "Arbetet verkar inte vara förankrat i ordinarie verksamhet.",
        ),
        recommendations: [
          {
            title:
              "Vad skulle krävas för att arbetet inte ska stanna vid en pilot?",
            description: "Arbetet verkar inte vara förankrat.",
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    const result = pruneUnfounded(draft, submission, "sv");
    expect(result[0].summary).toBe(
      "Arbetet verkar inte vara förankrat i ordinarie verksamhet.",
    );
    expect(result[0].recommendations[0].title).toMatch(/inte ska stanna/);
    expect(result[0].recommendations[0].description).toBe(
      "Arbetet verkar inte vara förankrat.",
    );
  });
});

describe("withObservations — a principle nobody answered", () => {
  it("marks the principle as answered only when some question of it has a chosen answer", () => {
    const areas = withObservations(
      [area(7, "Era svar …"), area(3, "Era svar …")],
      submission,
    );
    expect(areas[0].answered).toBe(true);
    // Principle 3 has no answers in the fixture at all.
    expect(areas[1].answered).toBe(false);
  });

  it("says nothing about coverage without a submission", () => {
    expect(withObservations([area(7, "…")], undefined)[0].answered).toBe(false);
  });
});

describe("groundDraft — indirect speech about a neutral answer", () => {
  it("repairs 'Ni har svarat varken instämmer' into a grammatical clause", () => {
    const draft = [
      area(
        5,
        "Ni har svarat varken instämmer eller tar avstånd på frågan om användaren enkelt kan se stegen.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      "Ni har svarat att ni varken instämmer eller tar avstånd på frågan om användaren enkelt kan se stegen.",
    );
  });

  it("leaves the code-written quote of the same answer alone", () => {
    const quote =
      "Ni har svarat ”Varken instämmer eller tar avstånd” på påståendet ”Användaren kan enkelt se stegen.”";
    expect(groundDraft([area(5, quote)], submission, "sv")[0].summary).toBe(
      quote,
    );
  });
});

describe("groundDraft — never ship a broken sentence", () => {
  it("drops a sentence that stops mid-clause, keeping the rest", () => {
    const draft = [
      {
        ...area(7, "Era svar tyder på att ni arbetar med framsyn."),
        recommendations: [
          {
            title: "Vad skulle krävas för att arbetet ska fortsätta?",
            // The middle sentence carries no claim any other rule would
            // touch; it simply stops on a function word.
            description:
              "Proaktiva tjänster förutsätter att data är korrekt. Piloten bygger på dataminimering och insikter, eller om det är. Vilka resurser skulle behövas?",
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    expect(
      groundDraft(draft, submission, "sv")[0].recommendations[0].description,
    ).toBe(
      "Proaktiva tjänster förutsätter att data är korrekt. Vilka resurser skulle behövas?",
    );
  });

  it("drops a consequence left without the sentence it referred to", () => {
    const draft = [
      {
        ...area(7, "Era svar tyder på att ni arbetar med framsyn."),
        recommendations: [
          {
            title: "Vem följer upp innovationsarbetet?",
            // The first sentence is an unfounded absence and goes; the second
            // refers back to it and would be left dangling.
            description:
              "Arbetet verkar inte vara förankrat i ordinarie verksamhet. Det kan också göra det svårare att följa upp över tid. Det kan vara värt att diskutera hur uppföljningen organiseras.",
            basedOn: ["q16-innovation-function"],
          },
        ],
      },
    ];
    const result = pruneUnfounded(
      groundDraft(draft, submission, "sv"),
      submission,
      "sv",
    );
    expect(result[0].recommendations[0].description).toBe(
      "Det kan vara värt att diskutera hur uppföljningen organiseras.",
    );
  });
});

describe("groundDraft — an absence inferred in a consequence", () => {
  it("cuts a tail that turns a neutral answer into something missing", () => {
    const draft = [
      area(
        5,
        "Ni har svarat att ni varken instämmer eller tar avstånd på frågan om användaren enkelt kan se stegen, vilket kan innebära att arbetet ännu inte är förankrat i verksamheten.",
      ),
    ];
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(
      "Ni har svarat att ni varken instämmer eller tar avstånd på frågan om användaren enkelt kan se stegen.",
    );
  });

  it("keeps a consequence that stays a possibility about the answer itself", () => {
    const kept =
      "Ni har svarat att ni varken instämmer eller tar avstånd på frågan om användaren enkelt kan se stegen, vilket kan göra det svårare att bedöma hur processen upplevs.";
    expect(groundDraft([area(5, kept)], submission, "sv")[0].summary).toBe(
      kept,
    );
  });

  it("reads 'framgår inte heller av era svar' as the same claim", () => {
    const draft = [
      area(
        5,
        "Det framgår inte heller av era svar om ni har mänskliga kontroller.",
      ),
    ];
    // q12 is a "Nej": the claim is a misreport and is replaced by the answer.
    expect(groundDraft(draft, submission, "sv")[0].summary).toBe(q12);
  });
});

describe("checkGrounding — who took the neutral position", () => {
  it("flags a neutral stance attributed to someone other than the respondents", () => {
    const draft = [
      area(
        5,
        "Ni har svarat att ägaren av tjänstens användarresa varken instämmer eller tar avstånd från att ha mandat.",
      ),
    ];
    expect(
      checkGrounding(draft, submission, "sv").map((f) => f.term),
    ).toContain("neutral answer given to someone else");
  });

  it("leaves the respondents' own neutral answer alone", () => {
    const draft = [
      area(
        5,
        "Ni har svarat att ni varken instämmer eller tar avstånd på frågan om användaren enkelt kan se stegen.",
      ),
    ];
    expect(checkGrounding(draft, submission, "sv")).toEqual([]);
  });
});

describe("checkGrounding — a strength filed as an uncertainty", () => {
  const summaryDraft = (gap: string, basedOn: string[]) => ({
    assessmentSummary: {
      overallLevel: "partial",
      overallScore: 40,
      overallRecommendation: "Era svar tyder på en blandad bild.",
      keyStrengths: [
        {
          text: "Ni har svarat att ni har en innovationsfunktion.",
          basedOn: ["q16-innovation-function"],
        },
      ],
      keyGaps: [{ text: gap, basedOn }],
    },
    areaAssessments: [],
    implementationRecommendations: [],
    metadata: { projectName: "x" },
  });

  it("flags an uncertainty that rests only on answers the respondents agreed to", () => {
    const findings = checkGrounding(
      summaryDraft(
        "Ni har svarat ”Ja” på frågan ”Har organisationen inrättat en funktion för innovation?”",
        ["q16-innovation-function"],
      ),
      submission,
      "sv",
    );
    expect(findings.map((f) => f.term)).toContain("agreement as uncertainty");
  });

  it("leaves an uncertainty that says what a positive answer does not show", () => {
    const findings = checkGrounding(
      summaryDraft(
        "Ni har svarat att ni har en innovationsfunktion, men det framgår inte av era svar hur den är bemannad.",
        ["q16-innovation-function"],
      ),
      submission,
      "sv",
    );
    expect(findings.map((f) => f.term)).not.toContain(
      "agreement as uncertainty",
    );
  });
});
