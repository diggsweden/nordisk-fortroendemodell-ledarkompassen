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
});
