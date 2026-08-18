// @vitest-environment node
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { getFormById } from "@/forms";
import { FormService } from "./FormService";

const run = <A>(effect: Effect.Effect<A, unknown, FormService>) =>
  Effect.runPromise(effect.pipe(Effect.provide(FormService.Default)));

describe("FormService.buildPromptContext — multi-page forms", () => {
  it("includes a Form Pages block, per-field page lines, and guidance", async () => {
    const form = getFormById("wizard-hcg-self-assessment", "en");
    if (!form) throw new Error("form not found");

    const result = await run(
      Effect.gen(function* () {
        const svc = yield* FormService;
        return yield* svc.buildPromptContext({
          form,
          fieldState: {},
          currentStep: 3,
          locale: "en",
        });
      }),
    );

    const all = result.systemPrompt.map((m) => m.content).join("\n");

    expect(all).toContain("## Form Pages");
    expect(all).toContain("Current Page: 3");
    // 9 pages listed
    expect(all).toMatch(/Page 9:/);
    // Current page is marked in the page list (and only there)
    expect(all).toMatch(/- Page 3: .+ <- user is here/);
    expect(all).not.toMatch(/- Page 2: .+ <- user is here/);
    // Per-field page attribution within the q1 field block only —
    // the (?: {2}.*\n)*? lazily spans indented continuation lines so the
    // match cannot leak into a later field's Page line.
    expect(all).toMatch(
      /ID: q1-budget-for-involvement\n(?: {2}.*\n)*? {2}Page: 2 /,
    );
    // Cross-page edit guidance
    expect(all).toContain("BEFORE the current page");
    // Wizard forms carry the step only as Current Page, not Current Step
    expect(all).not.toContain("Current Step:");
  });

  it("treats a missing currentStep as unknown (assume page 1)", async () => {
    const form = getFormById("wizard-hcg-self-assessment", "en");
    if (!form) throw new Error("form not found");

    const result = await run(
      Effect.gen(function* () {
        const svc = yield* FormService;
        return yield* svc.buildPromptContext({
          form,
          fieldState: {},
          locale: "en",
        });
      }),
    );

    const all = result.systemPrompt.map((m) => m.content).join("\n");

    expect(all).toContain("Current Page: unknown (assume page 1)");
    expect(all).not.toContain("<- user is here");
  });

  it("emits no pages block for single-page forms", async () => {
    const form = getFormById("ai-risk-assessment", "en");
    if (!form) throw new Error("form not found");

    const result = await run(
      Effect.gen(function* () {
        const svc = yield* FormService;
        return yield* svc.buildPromptContext({
          form,
          fieldState: {},
          locale: "en",
        });
      }),
    );

    const all = result.systemPrompt.map((m) => m.content).join("\n");
    expect(all).not.toContain("## Form Pages");
  });

  it("labels numbered pages as principles and leaves unnumbered pages bare", async () => {
    const form = getFormById("wizard-hcg-self-assessment", "en");
    if (!form) throw new Error("form not found");

    const result = await run(
      Effect.gen(function* () {
        const svc = yield* FormService;
        return yield* svc.buildPromptContext({
          form,
          fieldState: {},
          currentStep: 3,
          locale: "en",
        });
      }),
    );

    const all = result.systemPrompt.map((m) => m.content).join("\n");

    // Page 3 is the second numbered page -> "Principle 2"
    expect(all).toContain("- Page 3: Principle 2 — Communicate clearly");
    // Page 1 is the unnumbered intro step -> bare title, no principle label
    expect(all).toContain("- Page 1: About your initiative");
    // The old "(step N of M)" suffix is gone
    expect(all).not.toMatch(/\(step \d+ of \d+\)/);
  });
});

describe("FormService.buildPromptContext — suggestion status", () => {
  const fieldId = "q1-budget-for-involvement";

  const contextFor = async (
    status: "pending" | "confirmed" | "rejected",
    value: string,
  ) => {
    const form = getFormById("wizard-hcg-self-assessment", "en");
    if (!form) throw new Error("form not found");

    const result = await run(
      Effect.gen(function* () {
        const svc = yield* FormService;
        return yield* svc.buildPromptContext({
          form,
          fieldState: {
            [fieldId]: {
              value,
              editSuggestion: {
                status,
                suggestedValue: "AI value",
                originalValue: "",
              },
            },
          },
          locale: "en",
        });
      }),
    );

    return result.systemPrompt.map((m) => m.content).join("\n");
  };

  it("surfaces a PENDING SUGGESTION for still-pending suggestions", async () => {
    const all = await contextFor("pending", "");
    expect(all).toContain("[PENDING SUGGESTION: AI value]");
  });

  it("does not label a confirmed suggestion as pending", async () => {
    const all = await contextFor("confirmed", "AI value");
    expect(all).toContain("AI value");
    expect(all).not.toContain("PENDING SUGGESTION");
  });

  it("surfaces a rejected suggestion as rejected, not pending", async () => {
    const all = await contextFor("rejected", "");
    expect(all).not.toContain("PENDING SUGGESTION");
    expect(all).toContain("[REJECTED SUGGESTION: AI value]");
  });
});
