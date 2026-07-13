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
    // Per-field page attribution in Available Fields
    expect(all).toMatch(/ID: q1-budget-for-involvement[\s\S]*?Page: 2/);
    // Cross-page edit guidance
    expect(all).toContain("BEFORE the current page");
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
