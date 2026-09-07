// @vitest-environment node
import { Effect, Layer } from "effect";
import { beforeEach, describe, expect, it } from "vitest";

import type { GenerateObjectParams } from "@/lib/effect/services/analysis-types";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import { applyRewrites, repairRegister } from "./analysis-repair";
import type { AreaAssessment } from "./report-schema";

const clean: AreaAssessment = {
  areaName: "Kommunicera tydligt",
  areaNumber: 2,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 40,
  summary: "Era svar tyder på att ni testar meddelanden ibland.",
  keyObservations: ["Ni har svarat att ni testar meddelanden med användare."],
  recommendations: [
    {
      title: "Vem ansvarar hos er för att texter testas?",
      description: "Era svar lämnar frågan öppen.",
      basedOn: ["q3-message-testing"],
    },
  ],
  basedOn: ["q3-message-testing"],
};

const violating: AreaAssessment = {
  ...clean,
  summary: "Det saknas information om vem som ansvarar för texterna.",
};

const fixedText = "Det framgår inte av era svar vem som ansvarar för texterna.";

const calls: GenerateObjectParams<unknown>[] = [];

/** A generation stub that answers each call with the next queued result. */
const generationAnswering = (results: unknown[]) =>
  Layer.succeed(GenerationService, {
    generateObject: <T>(params: GenerateObjectParams<T>) => {
      calls.push(params as GenerateObjectParams<unknown>);
      return Effect.succeed(results[calls.length - 1] as T);
    },
  } as unknown as GenerationService);

const run = <T>(draft: T, ...modelAnswers: unknown[]) =>
  Effect.runPromise(
    repairRegister({
      draft,
      locale: "sv",
      functionId: "hcgSelfAssessment.perArea",
    }).pipe(Effect.provide(generationAnswering(modelAnswers))),
  );

describe("repairRegister — string-level incisions", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("returns a clean draft untouched without calling the model", async () => {
    const result = await run(clean, { unexpected: true });
    expect(result).toBe(clean);
    expect(calls).toHaveLength(0);
  });

  it("sends only the flagged strings and splices the rewrites back by path", async () => {
    const result = await run(violating, {
      rewrites: [{ path: "summary", text: fixedText }],
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].functionId).toBe("hcgSelfAssessment.perArea.repair");
    expect(calls[0].prompt).toContain("path: summary");
    expect(calls[0].prompt).toContain("Det saknas information");
    // Nothing that was not flagged travels to the model.
    expect(calls[0].prompt).not.toContain(violating.keyObservations[0]);
    expect(calls[0].prompt).not.toContain("Vem ansvarar hos er");
    // The repair does not carry the analysis brief, only the register.
    expect(calls[0].system).toMatch(/## Register/);
    expect(calls[0].system).not.toMatch(/Research Context|What the Compass Is/);

    expect(result.summary).toBe(fixedText);
    expect(result.keyObservations).toEqual(violating.keyObservations);
    expect(result.recommendations).toEqual(violating.recommendations);
    expect(result.score).toBe(violating.score);
  });

  it("repairs a whole array of sections in one call, addressing strings by index", async () => {
    const sections = [clean, violating];
    const result = await run(sections, {
      rewrites: [{ path: "[1].summary", text: fixedText }],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain("[1].summary");
    expect(result[0]).toEqual(clean);
    expect(result[1].summary).toBe(fixedText);
  });

  it("tries a second time, and keeps and logs what still fails", async () => {
    const stillBad = "Det saknas fortfarande information om ansvaret.";
    const result = await run(
      violating,
      { rewrites: [{ path: "summary", text: stillBad }] },
      { rewrites: [{ path: "summary", text: stillBad }] },
    );
    expect(calls).toHaveLength(2);
    // The second call is asked about the same string, and only that string.
    expect(calls[1].prompt).toContain("path: summary");
    expect(result.summary).toBe(stillBad);
  });

  it("stops after the first attempt when it worked", async () => {
    const result = await run(violating, {
      rewrites: [{ path: "summary", text: fixedText }],
    });
    expect(calls).toHaveLength(1);
    expect(result.summary).toBe(fixedText);
  });

  it("ignores rewrites for paths it did not ask about", async () => {
    const result = await run(violating, {
      rewrites: [
        { path: "summary", text: fixedText },
        {
          path: "keyObservations[0]",
          text: "Something the model was not asked for.",
        },
        { path: "nope[9].missing", text: "irrelevant" },
      ],
    });
    expect(result.summary).toBe(fixedText);
    expect(result.keyObservations[0]).toBe(violating.keyObservations[0]);
  });
});

describe("applyRewrites", () => {
  it("sets nested strings addressed by dotted and indexed paths", () => {
    const draft = {
      areaAssessments: [
        { recommendations: [{ title: "a" }, { title: "b" }], summary: "s" },
      ],
    };
    const patched = applyRewrites(draft, [
      { path: "areaAssessments[0].recommendations[1].title", text: "B" },
      { path: "areaAssessments[0].summary", text: "S" },
    ]);
    expect(patched.areaAssessments[0].recommendations[1].title).toBe("B");
    expect(patched.areaAssessments[0].summary).toBe("S");
    expect(patched.areaAssessments[0].recommendations[0].title).toBe("a");
    // The input is not mutated.
    expect(draft.areaAssessments[0].summary).toBe("s");
  });
});

describe("repairRegister — grounding findings from the caller", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("merges the caller's check with the register lint and sends its note along", async () => {
    const draft = {
      ...clean,
      summary: "Det framgår inte av era svar om kontroller finns.",
    };
    const result = await Effect.runPromise(
      repairRegister({
        draft,
        locale: "sv",
        functionId: "hcgSelfAssessment.perArea",
        check: (current) =>
          current.summary.includes("framgår inte")
            ? [
                {
                  category: "grounding",
                  term: "framgår inte av era svar",
                  excerpt: current.summary,
                  path: "summary",
                  note: "every question this rests on was answered (q12-human-checks: no)",
                },
              ]
            : [],
      }).pipe(
        Effect.provide(
          generationAnswering([
            {
              rewrites: [
                {
                  path: "summary",
                  text: "Ni har svarat att ni inte har byggt in mänskliga kontroller.",
                },
              ],
            },
          ]),
        ),
      ),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain('grounding "framgår inte av era svar"');
    expect(calls[0].prompt).toContain("q12-human-checks: no");
    expect(result.summary).toBe(
      "Ni har svarat att ni inte har byggt in mänskliga kontroller.",
    );
  });
});

describe("repairRegister — a slow repair never costs the analysis its time budget", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("keeps the unrepaired draft when the model does not answer within the budget", async () => {
    const neverAnswers = Layer.succeed(GenerationService, {
      generateObject: () => Effect.never,
    } as unknown as GenerationService);
    const result = await Effect.runPromise(
      repairRegister({
        draft: violating,
        locale: "sv",
        functionId: "hcgSelfAssessment.perArea",
        timeout: "50 millis",
      }).pipe(Effect.provide(neverAnswers)),
    );
    expect(result).toEqual(violating);
  });
});

describe("repairRegister — what code can settle without a model", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("applies a literal fix and never calls the model when nothing else is flagged", async () => {
    const result = await run(
      {
        ...clean,
        summary: "En fast budget skulle kunna ge utrymme för test.",
      },
      { unexpected: true },
    );
    expect(result.summary).toBe("En fast budget kan ge utrymme för test.");
    expect(calls).toHaveLength(0);
  });

  it("asks the model only about what the literal fix did not settle", async () => {
    const result = await run(
      {
        ...clean,
        summary:
          "En fast budget skulle kunna ge utrymme för test, vilket är avgörande.",
      },
      { rewrites: [{ path: "summary", text: fixedText }] },
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain("kan ge utrymme");
    expect(calls[0].prompt).not.toContain("skulle kunna ge");
    expect(result.summary).toBe(fixedText);
  });
});
