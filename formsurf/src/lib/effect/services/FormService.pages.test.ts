// @vitest-environment node
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { getFormById } from "@/forms";
import { FormService } from "./FormService";

const run = <A>(effect: Effect.Effect<A, unknown, FormService>) =>
  Effect.runPromise(effect.pipe(Effect.provide(FormService.Default)));

describe("FormService.buildPromptContext — multi-page forms", () => {
  it("includes a Form Pages block, per-field page lines, and guidance", async () => {
    const form = getFormById("hcg-self-assessment", "en");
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
    // The page list is static — the step is not marked inside it
    expect(all).not.toContain("<- user is here");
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
    const form = getFormById("hcg-self-assessment", "en");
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

    expect(all).toContain("## Active Page");
    expect(all).toContain("Current Page: unknown (assume page 1)");
  });

  it("emits no pages block for single-page forms", async () => {
    // Every registered form is a wizard now — strip sections from a real
    // form to exercise the single-page branch.
    const base = getFormById("hcg-self-assessment", "en");
    if (!base) throw new Error("form not found");
    const form = { ...base, sections: undefined };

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

  it("labels numbered pages as steps and leaves unnumbered pages bare", async () => {
    const form = getFormById("hcg-self-assessment", "en");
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

    // Page 3 is the second numbered page -> "Step 2" (form-neutral label —
    // "Principle" is HCG UI vocabulary, not prompt vocabulary)
    expect(all).toContain("- Page 3: Step 2 — Communicate clearly");
    // Page 1 is the unnumbered intro step -> bare title, no step label
    expect(all).toContain("- Page 1: About your initiative");
    // The old "(step N of M)" suffix is gone
    expect(all).not.toMatch(/\(step \d+ of \d+\)/);
  });

  it("puts the active page in its own block after the static blocks", async () => {
    const form = getFormById("hcg-self-assessment", "en");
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

    const headings = result.systemPrompt.map(
      (m) => String(m.content).split("\n")[0],
    );

    expect(headings).toContain("## Active Page");
    // Volatile blocks live at the tail: the static field schema must come first
    expect(headings.indexOf("## Available Fields")).toBeLessThan(
      headings.indexOf("## Active Page"),
    );
    expect(headings.indexOf("## Active Page")).toBeLessThan(
      headings.indexOf("## Current Field State"),
    );

    const activeBlock = result.systemPrompt.find((m) =>
      String(m.content).startsWith("## Active Page"),
    );
    expect(activeBlock?.content).toContain(
      "Current Page: 3 (Step 2 — Communicate clearly)",
    );
  });

  it("emits a pages block for ai-risk-assessment (6 numbered steps)", async () => {
    const form = getFormById("ai-risk-assessment", "en");
    if (!form) throw new Error("form not found");

    const result = await run(
      Effect.gen(function* () {
        const svc = yield* FormService;
        return yield* svc.buildPromptContext({
          form,
          fieldState: {},
          currentStep: 2,
          locale: "en",
        });
      }),
    );

    const all = result.systemPrompt.map((m) => m.content).join("\n");

    expect(all).toContain("## Form Pages");
    expect(all).toContain("- Page 2: Step 2 — Legal and ethics");
    expect(all).toMatch(/Page 6:/);
    expect(all).not.toMatch(/Page 7:/);
    expect(all).toContain("Current Page: 2 (Step 2 — Legal and ethics)");
  });

  it("keeps every block before the active page identical across steps", async () => {
    const form = getFormById("hcg-self-assessment", "en");
    if (!form) throw new Error("form not found");

    const promptFor = (currentStep: number) =>
      run(
        Effect.gen(function* () {
          const svc = yield* FormService;
          return yield* svc.buildPromptContext({
            form,
            fieldState: {},
            currentStep,
            locale: "en",
          });
        }),
      );

    const [onStep2, onStep7] = await Promise.all([promptFor(2), promptFor(7)]);

    const staticPrefix = (messages: typeof onStep2.systemPrompt) => {
      const index = messages.findIndex((m) =>
        String(m.content).startsWith("## Active Page"),
      );
      expect(index).toBeGreaterThan(0);
      return messages.slice(0, index).map((m) => m.content);
    };

    // The cacheable prefix — providers key on it, so a step change must not
    // alter a single byte of it.
    expect(staticPrefix(onStep2.systemPrompt)).toEqual(
      staticPrefix(onStep7.systemPrompt),
    );

    // ...and the step really does differ in the tail, or the check above is vacuous.
    const activeOf = (messages: typeof onStep2.systemPrompt) =>
      messages.find((m) => String(m.content).startsWith("## Active Page"))
        ?.content;
    expect(activeOf(onStep2.systemPrompt)).not.toEqual(
      activeOf(onStep7.systemPrompt),
    );
  });

  it("includes each principle's description and the framing rule", async () => {
    const form = getFormById("hcg-self-assessment", "en");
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

    const pagesBlock = result.systemPrompt.find((m) =>
      String(m.content).startsWith("## Form Pages"),
    );
    if (!pagesBlock) throw new Error("no Form Pages block");
    const block = String(pagesBlock.content);

    // Step 2's description follows its page line, indented
    expect(block).toMatch(
      /- Page 3: Step 2 — Communicate clearly\n {4}Covers: Use simple and easy-to-understand language/,
    );
    // Every one of the 8 principles carries a description
    expect(block.match(/^ {4}Covers: /gm) ?? []).toHaveLength(8);
    // Guidance is framed by the active step without narrowing the scope
    expect(block).toContain("Frame guidance around that step");
    expect(block).toContain("answer questions about ANY part of the form");
  });
});

describe("FormService.buildPromptContext — suggestion status", () => {
  const fieldId = "q1-budget-for-involvement";

  const contextFor = async (
    status: "pending" | "confirmed" | "rejected",
    value: string,
  ) => {
    const form = getFormById("hcg-self-assessment", "en");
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
