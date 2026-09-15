// @vitest-environment node
import { Effect, Layer } from "effect";
import { beforeEach, describe, expect, it } from "vitest";

import { AIError } from "@/lib/effect/errors";
import type { GenerateObjectParams } from "@/lib/effect/services/analysis-types";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import type { LintFinding } from "./analysis-register";
import {
  dropFailing,
  modelStrings,
  reasonsOf,
  reviewDraft,
} from "./analysis-review";

const area = {
  areaName: "Kommunicera tydligt",
  areaNumber: 2,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 40,
  summary: "Era svar tyder på att ni testar meddelanden ibland.",
  keyObservations: ["Ni har svarat ”Instämmer delvis” på påståendet ”…”"],
  recommendations: [
    {
      title: "Vem ansvarar hos er för att texter testas?",
      description: "Era svar lämnar frågan om ansvaret öppen.",
      basedOn: ["q3-message-testing"],
    },
    {
      title: "Hur följer ni upp att budskapen förstås?",
      description: "Det saknas en rutin för uppföljning.",
      basedOn: ["q3-message-testing"],
    },
  ],
  basedOn: ["q3-message-testing"],
};

const finding = (
  path: string,
  category: "grounding" | "review" = "grounding",
): LintFinding => ({
  category,
  term: category === "grounding" ? "unsupported claim" : "register",
  excerpt: "…",
  path,
  note: `about ${path}`,
});

describe("modelStrings", () => {
  it("lists the model's prose with its paths and skips code-written and non-prose keys", () => {
    expect(modelStrings(area).map((s) => s.path)).toEqual([
      "summary",
      "recommendations[0].title",
      "recommendations[0].description",
      "recommendations[1].title",
      "recommendations[1].description",
    ]);
  });

  it("addresses an array of sections by index and skips empty strings", () => {
    const paths = modelStrings([area, { ...area, summary: "  " }]).map(
      (s) => s.path,
    );
    expect(paths).toContain("[0].summary");
    expect(paths).not.toContain("[1].summary");
    expect(paths).toContain("[1].recommendations[0].title");
  });
});

describe("dropFailing", () => {
  it("drops the whole item a finding points into, highest index first, without mutating the input", () => {
    const { draft, dropped, kept } = dropFailing(area, [
      finding("recommendations[0].description"),
      finding("recommendations[1].title"),
    ]);
    expect(draft.recommendations).toEqual([]);
    expect(dropped).toEqual(["recommendations[1]", "recommendations[0]"]);
    expect(kept).toEqual([]);
    expect(area.recommendations).toHaveLength(2);
  });

  it("drops one item and keeps the others in order", () => {
    const { draft, dropped } = dropFailing(area, [
      finding("recommendations[0].title"),
      finding("recommendations[0].description"),
    ]);
    expect(draft.recommendations.map((r) => r.title)).toEqual([
      "Hur följer ni upp att budskapen förstås?",
    ]);
    expect(dropped).toEqual(["recommendations[0]"]);
  });

  it("keeps a string that is not part of a droppable item and reports it", () => {
    const { draft, dropped, kept } = dropFailing(area, [finding("summary")]);
    expect(draft).toEqual(area);
    expect(dropped).toEqual([]);
    expect(kept).toEqual(["summary"]);
  });

  it("never drops a whole principle", () => {
    const { draft, kept } = dropFailing([area], [finding("[0].summary")]);
    expect(draft).toHaveLength(1);
    expect(kept).toEqual(["[0].summary"]);
  });

  it("drops summary items and collected points, and keeps the closing paragraph", () => {
    const synthesis = {
      assessmentSummary: {
        overallRecommendation: "Era svar tyder på …",
        keyStrengths: [
          { text: "a", basedOn: ["q1"] },
          { text: "b", basedOn: ["q2"] },
        ],
        keyGaps: [{ text: "c", basedOn: ["q3"] }],
      },
      implementationRecommendations: [
        {
          category: "implementation",
          actions: [
            {
              title: "t1",
              description: "d1",
              relatedAreas: [],
              basedOn: ["q1"],
            },
            {
              title: "t2",
              description: "d2",
              relatedAreas: [],
              basedOn: ["q2"],
            },
          ],
        },
      ],
    };
    const { draft, dropped, kept } = dropFailing(synthesis, [
      finding("assessmentSummary.keyStrengths[0].text"),
      finding("implementationRecommendations[0].actions[1].description"),
      finding("assessmentSummary.overallRecommendation"),
    ]);
    expect(draft.assessmentSummary.keyStrengths.map((s) => s.text)).toEqual([
      "b",
    ]);
    expect(draft.assessmentSummary.keyGaps).toHaveLength(1);
    expect(
      draft.implementationRecommendations[0].actions.map((a) => a.title),
    ).toEqual(["t1"]);
    expect(dropped).toEqual(
      expect.arrayContaining([
        "assessmentSummary.keyStrengths[0]",
        "implementationRecommendations[0].actions[1]",
      ]),
    );
    expect(kept).toEqual(["assessmentSummary.overallRecommendation"]);
  });
});

describe("reviewDraft", () => {
  const calls: GenerateObjectParams<unknown>[] = [];
  const answering = (result: unknown) =>
    Layer.succeed(GenerationService, {
      generateObject: <T>(params: GenerateObjectParams<T>) => {
        calls.push(params as GenerateObjectParams<unknown>);
        return Effect.succeed(result as T);
      },
    } as unknown as GenerationService);

  beforeEach(() => {
    calls.length = 0;
  });

  it("turns the reviewer's verdicts into findings the repair takes, ignoring passes and unknown paths", async () => {
    const findings = await Effect.runPromise(
      reviewDraft({
        draft: area,
        facts: "THE ANSWERS",
        functionId: "hcgSelfAssessment.perArea",
      }).pipe(
        Effect.provide(
          answering({
            items: [
              { path: "summary", verdict: "pass", reason: "" },
              {
                path: "recommendations[1].description",
                verdict: "grounding",
                reason: "q3 is [low]; no answer says a routine is missing",
              },
              {
                path: "recommendations[0].description",
                verdict: "register",
                reason: "restates the answer",
              },
              { path: "nope", verdict: "grounding", reason: "unknown path" },
            ],
          }),
        ),
      ),
    );

    expect(calls).toHaveLength(1);
    expect(calls[0].functionId).toBe("hcgSelfAssessment.perArea.review");
    expect(calls[0].temperature).toBe(0);
    expect(calls[0].prompt).toContain("THE ANSWERS");
    expect(calls[0].prompt).toContain("path: recommendations[1].description");
    // Code-written observations are not the model's to defend.
    expect(calls[0].prompt).not.toContain(area.keyObservations[0]);
    expect(calls[0].system).toMatch(/grounding/);
    expect(calls[0].system).toMatch(/register/);

    expect(findings).toEqual([
      {
        category: "grounding",
        term: "unsupported claim",
        excerpt: area.recommendations[1].description,
        path: "recommendations[1].description",
        note: "q3 is [low]; no answer says a routine is missing",
      },
      {
        category: "review",
        term: "register",
        excerpt: area.recommendations[0].description,
        path: "recommendations[0].description",
        note: "restates the answer",
      },
    ]);
  });

  it("does not call the model for a draft with no prose", async () => {
    const findings = await Effect.runPromise(
      reviewDraft({
        draft: { basedOn: ["q1"], keyObservations: ["x"] },
        facts: "F",
        functionId: "x",
      }).pipe(Effect.provide(answering({ items: [] }))),
    );
    expect(calls).toHaveLength(0);
    expect(findings).toEqual([]);
  });

  it("passes the draft with no findings when the reviewer does not answer in time", async () => {
    const neverAnswers = Layer.succeed(GenerationService, {
      generateObject: () => Effect.never,
    } as unknown as GenerationService);
    const findings = await Effect.runPromise(
      reviewDraft({
        draft: area,
        facts: "F",
        functionId: "x",
        timeout: "50 millis",
      }).pipe(Effect.provide(neverAnswers)),
    );
    expect(findings).toEqual([]);
  });

  it("passes the draft with no findings when the review call fails", async () => {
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
    const findings = await Effect.runPromise(
      reviewDraft({ draft: area, facts: "F", functionId: "x" }).pipe(
        Effect.provide(failing),
      ),
    );
    expect(findings).toEqual([]);
  });
});

describe("reasonsOf", () => {
  it("gives one line per distinct finding, path first", () => {
    expect(
      reasonsOf([
        finding("summary"),
        finding("summary"),
        finding("recommendations[0].title", "review"),
      ]),
    ).toEqual([
      "summary: about summary",
      "recommendations[0].title: about recommendations[0].title",
    ]);
  });
});
