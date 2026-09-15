// @vitest-environment node
import { Effect, Layer } from "effect";
import { beforeEach, describe, expect, it } from "vitest";

import { AIError } from "@/lib/effect/errors";
import type { GenerateObjectParams } from "@/lib/effect/services/analysis-types";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import { type LintFinding, lintReport } from "./analysis-register";
import { applyRewrites, parsePath, repairRegister } from "./analysis-repair";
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

const run = <T>(
  draft: T,
  findings: readonly LintFinding[],
  ...modelAnswers: unknown[]
) =>
  Effect.runPromise(
    repairRegister({
      draft,
      findings,
      locale: "sv",
      functionId: "hcgSelfAssessment.perArea",
    }).pipe(Effect.provide(generationAnswering(modelAnswers))),
  );

describe("repairRegister — string-level rewrites", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("returns the draft untouched without calling the model when nothing was found", async () => {
    const result = await run(clean, [], { unexpected: true });
    expect(result).toBe(clean);
    expect(calls).toHaveLength(0);
  });

  it("sends only the flagged strings and splices the rewrites back by path", async () => {
    const result = await run(violating, lintReport(violating, "sv"), {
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
    const result = await run(sections, lintReport(sections, "sv"), {
      rewrites: [{ path: "[1].summary", text: fixedText }],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain("[1].summary");
    expect(result[0]).toEqual(clean);
    expect(result[1].summary).toBe(fixedText);
  });

  it("makes one attempt and leaves what still fails to the caller's next review", async () => {
    const stillBad = "Det saknas fortfarande information om ansvaret.";
    const result = await run(
      violating,
      lintReport(violating, "sv"),
      { rewrites: [{ path: "summary", text: stillBad }] },
      { unexpected: true },
    );
    expect(calls).toHaveLength(1);
    expect(result.summary).toBe(stillBad);
  });

  it("ignores rewrites for paths it did not ask about", async () => {
    const result = await run(violating, lintReport(violating, "sv"), {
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

describe("applyRewrites and parsePath", () => {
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

  it("splits a path into keys and indices", () => {
    expect(parsePath("areaAssessments[0].recommendations[1].title")).toEqual([
      "areaAssessments",
      0,
      "recommendations",
      1,
      "title",
    ]);
    expect(parsePath("[1].summary")).toEqual([1, "summary"]);
  });

  it("refuses a path into the prototype chain, so a model-supplied path can never pollute it", () => {
    for (const path of [
      "__proto__.polluted",
      "constructor.prototype.polluted",
      "recommendations[0].__proto__.title",
    ]) {
      expect(parsePath(path)).toEqual([]);
    }
    const draft = { summary: "s" };
    const patched = applyRewrites(draft, [
      { path: "__proto__.polluted", text: "x" },
      { path: "constructor.prototype.polluted", text: "x" },
    ]);
    expect(patched).toEqual({ summary: "s" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("repairRegister — findings from the review", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("sends a review finding's note along and splices the rewrite", async () => {
    const draft = {
      ...clean,
      summary: "Det framgår inte av era svar om kontroller finns.",
    };
    const findings: LintFinding[] = [
      {
        category: "grounding",
        term: "unsupported claim",
        excerpt: draft.summary,
        path: "summary",
        note: "q12-human-checks is [no]: the answers do show it",
      },
    ];
    const rewritten = "Era svar lämnar öppet hur kontrollerna följs upp.";
    const result = await run(draft, findings, {
      rewrites: [{ path: "summary", text: rewritten }],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain('grounding "unsupported claim"');
    expect(calls[0].prompt).toContain("q12-human-checks is [no]");
    expect(result.summary).toBe(rewritten);
  });
});

describe("repairRegister — a slow or failing repair never costs the analysis", () => {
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
        findings: lintReport(violating, "sv"),
        locale: "sv",
        functionId: "hcgSelfAssessment.perArea",
        timeout: "50 millis",
      }).pipe(Effect.provide(neverAnswers)),
    );
    expect(result).toEqual(violating);
  });

  it("keeps the unrepaired draft when the model call fails", async () => {
    const failing = Layer.succeed(GenerationService, {
      generateObject: () =>
        Effect.fail(
          new AIError({
            cause: null,
            message: "provider down",
            provider: "test",
            retryable: false,
          }),
        ),
    } as unknown as GenerationService);
    const result = await Effect.runPromise(
      repairRegister({
        draft: violating,
        findings: lintReport(violating, "sv"),
        locale: "sv",
        functionId: "hcgSelfAssessment.perArea",
      }).pipe(Effect.provide(failing)),
    );
    expect(result).toEqual(violating);
  });
});

describe("repairRegister — what code can settle without a model", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("applies a literal fix and never calls the model when nothing else is flagged", async () => {
    const draft = {
      ...clean,
      summary: "En fast budget skulle kunna ge utrymme för test.",
    };
    const result = await run(draft, lintReport(draft, "sv"), {
      unexpected: true,
    });
    expect(result.summary).toBe("En fast budget kan ge utrymme för test.");
    expect(calls).toHaveLength(0);
  });

  it("asks the model only about what the literal fix did not settle", async () => {
    const draft = {
      ...clean,
      summary:
        "En fast budget skulle kunna ge utrymme för test, vilket är avgörande.",
    };
    const result = await run(draft, lintReport(draft, "sv"), {
      rewrites: [{ path: "summary", text: fixedText }],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain("kan ge utrymme");
    expect(calls[0].prompt).not.toContain("skulle kunna ge");
    expect(result.summary).toBe(fixedText);
  });
});
