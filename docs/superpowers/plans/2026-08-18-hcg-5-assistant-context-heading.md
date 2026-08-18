# HCG-5 Context-Aware Assistant Heading Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the active principle in the chat drawer heading, and give the model the same principle context without breaking prompt caching.

**Architecture:** The drawer header keeps its static `<h2>` and gains a lighter second line naming the active principle, computed client-side from `useOptionalWizard()`. Server-side, the multi-page prompt block splits in two: a static `## Form Pages` block (page list, principle labels, per-principle descriptions, rules) that stays inside the cacheable prompt prefix, and a new volatile `## Active Page` block moved to the prompt tail next to `## Current Field State`.

**Tech Stack:** Next.js 16 (App Router), TypeScript, Effect, next-intl, Tailwind, Vitest + @testing-library/react, Playwright.

**Spec:** `docs/superpowers/specs/2026-08-18-hcg-5-assistant-context-heading-design.md`

**Branch:** `HCG-5` (already checked out; the spec commit is on it).

**Working directory:** all paths below are relative to `formsurf/` unless stated otherwise. Run all commands from `formsurf/`.

---

## Background an implementer needs

- `WizardPage` (`src/lib/form-wizard.ts`) has: `page` (1-based), `title`, `description` (optional, from the section's `descriptionKey`), `numberedIndex` (1-based position among numbered pages, `null` for unnumbered pages like the intro step), `numberedTotal`, `sections`, `fieldIds`.
- The wizard form `wizard-hcg-self-assessment` has 9 pages: page 1 is the unnumbered intro ("About your initiative"), pages 2–9 are Principles 1–8.
- `FormService.buildPromptContext` (`src/lib/effect/services/FormService.ts:307`) assembles an array of system messages. Order today: base prompt → `## Form Information` → `## Form Pages` → `## Available Fields` → `## Current Field State`.
- Both configured providers (`AI_PROVIDER` = `mistral` | `openai`) use automatic prefix caching — no explicit `cacheControl` anywhere in `src/`. Anything volatile placed before a large static block invalidates that block on every request where it changes. That is the bug this plan fixes: `## Form Pages` currently carries the step and sits before `## Available Fields`.
- `buildSchemaContext` already tags each field with `Page: N (title)` (`FormService.ts:62-65`), so the page block never needs per-page field lists.
- Tests: `pnpm test` runs vitest (`src/**/*.test.{ts,tsx}`, happy-dom). `pnpm test:e2e` runs Playwright. `vitest.setup.ts` globally mocks `next-intl` with `useTranslations: () => (key) => key` — **that stub drops interpolation values**, so any component whose output is built from values must mock `next-intl` locally in its own test file (existing precedent: `src/hooks/use-suggestion-review.test.tsx:14`).
- `pnpm lint` (biome, writes fixes) and `pnpm typecheck` must both pass before each commit.

---

## File structure

| File | Responsibility | Action |
|------|----------------|--------|
| `src/lib/effect/services/FormService.ts` | `pageLabel`, static `buildPagesContext`, new volatile `buildActivePageContext`, message assembly order | Modify (`139-179`, `356-388`) |
| `src/lib/effect/services/FormService.pages.test.ts` | prompt block content, ordering, cache-prefix invariant | Modify + extend |
| `src/components/chat/chat-drawer-heading.tsx` | drawer title + active-principle line | Create |
| `src/components/chat/chat-drawer-heading.test.tsx` | heading states | Create |
| `src/components/chat/chat-drawer.tsx` | render the heading component in the header | Modify (`103-116`) |
| `src/messages/{sv,en,da,no,is,fi}.json` | `chat.contextHeading` joiner string | Modify |
| `tests/e2e/wizard-assistant-heading.spec.ts` | heading updates on step change, history survives | Create |

---

## Task 1: Label numbered pages as principles

The page list currently reads `- Page 3: Communicate clearly (step 2 of 8)`. The user's heading will say "Principle 2", so the model should see the same words. `(step N of M)` is dropped — the full page list is right there, and the base system prompt already enumerates the eight principles.

**Files:**
- Modify: `src/lib/effect/services/FormService.ts:139-179`
- Test: `src/lib/effect/services/FormService.pages.test.ts`

- [ ] **Step 1: Write the failing test**

Append this test inside the existing `describe("FormService.buildPromptContext — multi-page forms", ...)` block in `src/lib/effect/services/FormService.pages.test.ts` (after the `it("emits no pages block for single-page forms", ...)` test):

```typescript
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run src/lib/effect/services/FormService.pages.test.ts -t "labels numbered pages"`

Expected: FAIL — the received prompt contains `- Page 3: Communicate clearly (step 2 of 8)`, so `toContain("- Page 3: Principle 2 — Communicate clearly")` fails.

- [ ] **Step 3: Add the `pageLabel` helper and use it in the page list**

In `src/lib/effect/services/FormService.ts`, insert this function immediately **above** `buildPagesContext` (just before its doc comment at line 135):

```typescript
    /** Human label for a page: "Principle 2 — Communicate clearly". */
    function pageLabel(page: WizardPage): string {
      return page.numberedIndex !== null
        ? `Principle ${page.numberedIndex} — ${page.title}`
        : page.title;
    }
```

Then, inside `buildPagesContext`, replace the label computation:

```typescript
      const lines = pages.map((p) => {
        const label =
          p.numberedIndex !== null
            ? `${p.title} (step ${p.numberedIndex} of ${p.numberedTotal})`
            : p.title;
        const marker = p.page === validStep ? " <- user is here" : "";
        return `- Page ${p.page}: ${label}${marker}`;
      });
```

with:

```typescript
      const lines = pages.map((p) => {
        const marker = p.page === validStep ? " <- user is here" : "";
        return `- Page ${p.page}: ${pageLabel(p)}${marker}`;
      });
```

Leave everything else in `buildPagesContext` untouched — the `validStep` computation and the `Current Page:` line stay for now; Task 2 moves them.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run src/lib/effect/services/FormService.pages.test.ts`

Expected: PASS, all tests in the file (the pre-existing `- Page 3: .+ <- user is here` assertion still matches, because the marker is still appended).

- [ ] **Step 5: Lint, typecheck, commit**

```bash
pnpm lint && pnpm typecheck
git add src/lib/effect/services/FormService.ts src/lib/effect/services/FormService.pages.test.ts
git commit -m "feat(prompt): label wizard pages as principles in form context"
```

---

## Task 2: Move the active step to its own block at the prompt tail

This is the cache fix. `## Form Pages` becomes fully static; a new `## Active Page` message carries the step and is emitted after `## Available Fields`, immediately before `## Current Field State`.

**Files:**
- Modify: `src/lib/effect/services/FormService.ts:139-179` (split the function), `src/lib/effect/services/FormService.ts:356-388` (message assembly)
- Test: `src/lib/effect/services/FormService.pages.test.ts`

- [ ] **Step 1: Write the failing tests**

First, update the two existing tests that assert the old placement.

In `it("includes a Form Pages block, per-field page lines, and guidance", ...)`, replace these three lines:

```typescript
    // Current page is marked in the page list (and only there)
    expect(all).toMatch(/- Page 3: .+ <- user is here/);
    expect(all).not.toMatch(/- Page 2: .+ <- user is here/);
```

with:

```typescript
    // The page list is static — the step is not marked inside it
    expect(all).not.toContain("<- user is here");
```

In `it("treats a missing currentStep as unknown (assume page 1)", ...)`, replace:

```typescript
    expect(all).toContain("Current Page: unknown (assume page 1)");
    expect(all).not.toContain("<- user is here");
```

with:

```typescript
    expect(all).toContain("## Active Page");
    expect(all).toContain("Current Page: unknown (assume page 1)");
```

Then append these two new tests to the same `describe` block:

```typescript
  it("puts the active page in its own block after the static blocks", async () => {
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
      "Current Page: 3 (Principle 2 — Communicate clearly)",
    );
  });

  it("keeps every block before the active page identical across steps", async () => {
    const form = getFormById("wizard-hcg-self-assessment", "en");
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run src/lib/effect/services/FormService.pages.test.ts`

Expected: FAIL — `## Active Page` does not exist yet, so `expect(index).toBeGreaterThan(0)` fails (index is `-1`), `headings` has no `## Active Page` entry, and the still-present `<- user is here` marker fails the updated assertion in the first test.

- [ ] **Step 3: Split the function**

In `src/lib/effect/services/FormService.ts`, replace the whole of `buildPagesContext` (its doc comment plus body, lines 135-179 as they stand after Task 1 — everything from `/**` above `function buildPagesContext` through its closing `}`) with:

```typescript
    /**
     * Build the STATIC multi-page context block: the page list plus
     * cross-page behavior rules for the assistant.
     *
     * Deliberately step-free. Both configured providers (mistral, openai)
     * cache on the longest stable request prefix, so anything volatile here
     * would invalidate the large "Available Fields" block that follows it
     * on every step change. The active step gets its own block at the
     * prompt tail — see buildActivePageContext.
     */
    function buildPagesContext(pages: WizardPage[]): string {
      const lines = pages.map((p) => `- Page ${p.page}: ${pageLabel(p)}`);

      return [
        `This is a multi-step form with ${pages.length} pages:`,
        ...lines,
        "",
        "### Multi-Page Rules",
        "- You may suggest edits (editFields) for fields on ANY page.",
        "- When any edit targets a field on a page BEFORE the current page, you MUST explicitly tell the user which page it is on and what you suggested — they have already passed that page and will not see it otherwise.",
        "- Prefer fields on the current page unless the user asks otherwise.",
        "- Use navigateForm to move between pages when the user asks to go somewhere or wants to review a suggestion on another page. Offer navigation; do not navigate unasked.",
        "- Moving forward validates ONLY the current page; intermediate pages may be left blank and revisited later.",
        "- When the user asks to navigate, ALWAYS call navigateForm — never predict failure from earlier attempts or conversation history. Field state changes between turns; the tool's result is the only source of truth for whether navigation succeeds.",
      ].join("\n");
    }

    /**
     * Build the VOLATILE active-page block. Kept at the prompt tail next to
     * the field state so a step change invalidates only a few tokens of
     * cached prefix.
     */
    function buildActivePageContext(
      pages: WizardPage[],
      currentStep: number | undefined,
    ): string {
      // Treat non-integer or out-of-range steps as unknown — the client may
      // not have sent a step yet, or sent a stale/invalid one.
      const validStep =
        currentStep !== undefined &&
        Number.isInteger(currentStep) &&
        currentStep >= 1 &&
        currentStep <= pages.length
          ? currentStep
          : undefined;

      if (validStep === undefined) {
        return "Current Page: unknown (assume page 1)";
      }

      return `Current Page: ${validStep} (${pageLabel(pages[validStep - 1])})`;
    }
```

- [ ] **Step 4: Update the message assembly**

In `buildPromptContext`, replace the `## Form Pages` entry and add the new block. The array section currently reads:

```typescript
            // Form Pages (multi-page forms only)
            ...(wizardPages
              ? [
                  {
                    role: "system" as const,
                    content: `## Form Pages\n${buildPagesContext(wizardPages, currentStep)}`,
                  },
                ]
              : []),

            // Available Fields
            {
              role: "system",
              content: `## Available Fields\n${schemaContext}`,
            },

            // Current Field State
            {
              role: "system",
              content: `## Current Field State\n${fieldContext}`,
            },
```

Replace it with:

```typescript
            // Form Pages (multi-page forms only) — static, stays cacheable
            ...(wizardPages
              ? [
                  {
                    role: "system" as const,
                    content: `## Form Pages\n${buildPagesContext(wizardPages)}`,
                  },
                ]
              : []),

            // Available Fields
            {
              role: "system",
              content: `## Available Fields\n${schemaContext}`,
            },

            // Active Page (multi-page forms only) — volatile. Must stay AFTER
            // every static block: providers cache on the longest stable
            // prefix, so a step change here invalidates only the tail.
            ...(wizardPages
              ? [
                  {
                    role: "system" as const,
                    content: `## Active Page\n${buildActivePageContext(wizardPages, currentStep)}`,
                  },
                ]
              : []),

            // Current Field State
            {
              role: "system",
              content: `## Current Field State\n${fieldContext}`,
            },
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm vitest run src/lib/effect/services/FormService.pages.test.ts`

Expected: PASS, all tests in the file.

- [ ] **Step 6: Run the full unit suite**

Run: `pnpm test`

Expected: PASS. If `src/app/api/chat/route.test.ts` or another suite asserts on the old prompt shape, update those assertions the same way — the step now lives in `## Active Page`.

- [ ] **Step 7: Lint, typecheck, commit**

```bash
pnpm lint && pnpm typecheck
git add src/lib/effect/services/FormService.ts src/lib/effect/services/FormService.pages.test.ts
git commit -m "perf(prompt): move active wizard step to a tail block for prefix caching"
```

---

## Task 3: Give the model each principle's description and a framing rule

The section descriptions users read behind the info button (`sections.descriptions.prompt-N`) are already resolved onto `WizardPage.description` but never reach the model. Adding them to the now-static block costs eight paragraphs once, inside the cacheable prefix.

**Files:**
- Modify: `src/lib/effect/services/FormService.ts` (`buildPagesContext`)
- Test: `src/lib/effect/services/FormService.pages.test.ts`

- [ ] **Step 1: Write the failing test**

Append to the same `describe` block:

```typescript
  it("includes each principle's description and the framing rule", async () => {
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

    const pagesBlock = result.systemPrompt.find((m) =>
      String(m.content).startsWith("## Form Pages"),
    );
    if (!pagesBlock) throw new Error("no Form Pages block");
    const block = String(pagesBlock.content);

    // Principle 2's description follows its page line, indented
    expect(block).toMatch(
      /- Page 3: Principle 2 — Communicate clearly\n {4}Covers: Use simple and easy-to-understand language/,
    );
    // Every one of the 8 principles carries a description
    expect(block.match(/^ {4}Covers: /gm) ?? []).toHaveLength(8);
    // Guidance is framed by the active principle without narrowing the scope
    expect(block).toContain("Frame guidance around that principle");
    expect(block).toContain("answer questions about ANY part of the form");
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run src/lib/effect/services/FormService.pages.test.ts -t "principle's description"`

Expected: FAIL — no `Covers:` lines exist, so the first `toMatch` fails.

- [ ] **Step 3: Emit descriptions and the framing rule**

In `buildPagesContext`, replace:

```typescript
      const lines = pages.map((p) => `- Page ${p.page}: ${pageLabel(p)}`);
```

with:

```typescript
      const lines = pages.map((p) => {
        const line = `- Page ${p.page}: ${pageLabel(p)}`;
        // The description is what actually defines the principle — users read
        // it behind the section info button, so the model should have it too.
        return p.description ? `${line}\n    Covers: ${p.description}` : line;
      });
```

Then add the framing rule as the last entry of the rules array, after the `navigateForm` / "source of truth" rule:

```typescript
        "- The user sees an assistant heading naming the active principle. Frame guidance around that principle, but answer questions about ANY part of the form when asked.",
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run src/lib/effect/services/FormService.pages.test.ts`

Expected: PASS, all tests in the file — including the cache-prefix test from Task 2, since descriptions are step-independent.

- [ ] **Step 5: Lint, typecheck, commit**

```bash
pnpm lint && pnpm typecheck
git add src/lib/effect/services/FormService.ts src/lib/effect/services/FormService.pages.test.ts
git commit -m "feat(prompt): send principle descriptions and active-principle framing rule"
```

---

## Task 4: The heading component

**Files:**
- Create: `src/components/chat/chat-drawer-heading.tsx`
- Create: `src/components/chat/chat-drawer-heading.test.tsx`
- Modify: `src/messages/sv.json`, `src/messages/en.json`, `src/messages/da.json`, `src/messages/no.json`, `src/messages/is.json`, `src/messages/fi.json`

- [ ] **Step 1: Add the joiner translation to all six locales**

In each of `src/messages/{sv,en,da,no,is,fi}.json`, add `contextHeading` inside the existing `"chat"` object, directly after the `"title"` key. For example `src/messages/sv.json` goes from:

```json
    "title": "AI-assistent",
    "closeLabel": "Stäng chatt",
```

to:

```json
    "title": "AI-assistent",
    "contextHeading": "{label} — {title}",
    "closeLabel": "Stäng chatt",
```

Use the identical value `"{label} — {title}"` in all six files (em dash, U+2014, spaces either side). It lives in a per-locale file so translators can change the separator later without a code change. Do not add it to the per-form message files — `createFormTranslator` merges the global catalogue underneath form messages, and no form defines a `chat` namespace.

- [ ] **Step 2: Write the failing test**

Create `src/components/chat/chat-drawer-heading.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import { useWizard, WizardProvider } from "@/hooks/use-wizard";
import type { WizardPage } from "@/lib/form-wizard";
import { ChatDrawerHeading } from "./chat-drawer-heading";

// The global next-intl stub in vitest.setup.ts returns the key and drops
// interpolation values. This heading is built entirely out of values, so stub
// a translator here that actually substitutes them.
vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) =>
    (key: string, values?: Record<string, unknown>) => {
      if (namespace === "forms" && key === "numbering.principle") {
        return `Principle ${String(values?.index)}`;
      }
      if (namespace === "chat" && key === "contextHeading") {
        return `${String(values?.label)} — ${String(values?.title)}`;
      }
      return key;
    },
}));

function page(
  pageNumber: number,
  title: string,
  numberedIndex: number | null,
): WizardPage {
  const fieldIds = [`f${pageNumber}`];
  return {
    page: pageNumber,
    title,
    numberedIndex,
    numberedTotal: 2,
    sections: [
      {
        key: `s.${pageNumber}`,
        title,
        numbered: numberedIndex !== null,
        fieldIds,
      },
    ],
    fieldIds,
  };
}

/** Jumps the wizard to a page on click — WizardProvider always starts at 1. */
function GoTo({ to }: { to: number }) {
  const { goToPage } = useWizard();
  return (
    <button type="button" onClick={() => void goToPage(to)}>
      go
    </button>
  );
}

function renderHeading(pages: WizardPage[] | null, children?: ReactNode) {
  function Tree() {
    const form = useForm({ defaultValues: { f1: "", f2: "" } });
    return (
      <FormProvider {...form}>
        <WizardProvider pages={pages}>
          <ChatDrawerHeading title="AI Assistant" />
          {children}
        </WizardProvider>
      </FormProvider>
    );
  }
  return render(<Tree />);
}

describe("ChatDrawerHeading", () => {
  it("shows the principle line when a numbered page is active", () => {
    renderHeading([page(1, "Communicate clearly", 1)]);

    expect(
      screen.getByRole("heading", { name: "AI Assistant" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Principle 1 — Communicate clearly"),
    ).toBeInTheDocument();
  });

  it("shows only the neutral title on an unnumbered page", () => {
    renderHeading([page(1, "About your initiative", null)]);

    expect(
      screen.getByRole("heading", { name: "AI Assistant" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Principle/)).not.toBeInTheDocument();
  });

  it("shows only the neutral title when there is no wizard", () => {
    renderHeading(null);

    expect(
      screen.getByRole("heading", { name: "AI Assistant" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Principle/)).not.toBeInTheDocument();
  });

  it("follows the active page across navigation", async () => {
    renderHeading(
      [page(1, "About your initiative", null), page(2, "Communicate clearly", 1)],
      <GoTo to={2} />,
    );

    expect(screen.queryByText(/Principle/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "go" }));

    expect(
      await screen.findByText("Principle 1 — Communicate clearly"),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `pnpm vitest run src/components/chat/chat-drawer-heading.test.tsx`

Expected: FAIL at import — `Failed to resolve import "./chat-drawer-heading"`.

- [ ] **Step 4: Write the component**

Create `src/components/chat/chat-drawer-heading.tsx`:

```tsx
"use client";

/**
 * ChatDrawerHeading - the drawer's title plus a context line naming the
 * principle the conversation currently concerns.
 *
 * The <h2> stays the neutral assistant title, so the drawer's accessible
 * name never moves. The principle line sits below it with lighter emphasis
 * and is omitted whenever no numbered principle is active — the intro step,
 * or a form with no wizard at all. That omission IS the neutral default.
 *
 * No aria-live: the step change is user-initiated and the form's own heading
 * changes at the same moment, so announcing it here too is redundant.
 */

import { useTranslations } from "next-intl";

import { useOptionalWizard } from "@/hooks/use-wizard";

type ChatDrawerHeadingProps = {
  /** Neutral assistant title, resolved server-side from `chat.title` */
  title: string;
};

export function ChatDrawerHeading({ title }: ChatDrawerHeadingProps) {
  const t = useTranslations("chat");
  const tForms = useTranslations("forms");
  const wizard = useOptionalWizard();

  const activePage = wizard?.pages[wizard.currentPage - 1];
  const contextHeading =
    activePage && activePage.numberedIndex !== null
      ? t("contextHeading", {
          label: tForms("numbering.principle", {
            index: activePage.numberedIndex,
          }),
          title: activePage.title,
        })
      : null;

  return (
    <div className="min-w-0">
      <h2 className="text-base font-semibold">{title}</h2>
      {contextHeading && (
        <p className="truncate text-sm font-normal text-white/80">
          {contextHeading}
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm vitest run src/components/chat/chat-drawer-heading.test.tsx`

Expected: PASS, 4 tests.

- [ ] **Step 6: Lint, typecheck, commit**

```bash
pnpm lint && pnpm typecheck
git add src/components/chat/chat-drawer-heading.tsx src/components/chat/chat-drawer-heading.test.tsx src/messages
git commit -m "feat(chat): add drawer heading component with active principle line"
```

---

## Task 5: Wire the heading into the drawer header

**Files:**
- Modify: `src/components/chat/chat-drawer.tsx:103-116`

- [ ] **Step 1: Replace the static `<h2>`**

In `src/components/chat/chat-drawer.tsx`, add the import next to the existing local imports:

```tsx
import { ChatDrawerHeading } from "./chat-drawer-heading";
```

Then replace the header block, which currently reads:

```tsx
        <header className="flex shrink-0 items-center justify-between rounded-t-2xl bg-digg-green-100 px-4 py-3.5 text-white lg:rounded-none lg:rounded-tl-2xl">
          <h2 className="text-base font-semibold">{title}</h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={close}
            className="size-8 text-white hover:bg-white/10 hover:text-white"
            aria-label={closeLabel}
          >
            <XIcon className="size-4" />
          </Button>
          <p className="sr-only">{description}</p>
        </header>
```

with:

```tsx
        <header className="flex shrink-0 items-start justify-between gap-2 rounded-t-2xl bg-digg-green-100 px-4 py-3.5 text-white lg:rounded-none lg:rounded-tl-2xl">
          <ChatDrawerHeading title={title} />
          <Button
            variant="ghost"
            size="icon"
            onClick={close}
            className="size-8 shrink-0 text-white hover:bg-white/10 hover:text-white"
            aria-label={closeLabel}
          >
            <XIcon className="size-4" />
          </Button>
          <p className="sr-only">{description}</p>
        </header>
```

`items-center` → `items-start` so the close button aligns with the title rather than centring against a two-line column; `gap-2` + `shrink-0` keep the button clear of a long principle line, which the heading truncates.

The `title` prop is unchanged and still feeds `<aside aria-label={title}>` — the landmark name stays stable while the visible principle line changes.

- [ ] **Step 2: Run the full unit suite**

Run: `pnpm test`

Expected: PASS.

- [ ] **Step 3: Verify in the running app**

Start the dev server if it isn't running (`pnpm dev`), then use the `next-dev-loop` skill to check `/sv/form/wizard-hcg-self-assessment/form`:

- On load (intro step) the drawer header shows only "AI-assistent".
- Fill the three context textareas, click "Nästa - Princip 1": the header gains a lighter second line reading "Princip 1 — Sätt mänskliga behov och vardagsliv i centrum".
- The close button stays vertically aligned with "AI-assistent" and does not overlap the second line.

- [ ] **Step 4: Lint, typecheck, commit**

```bash
pnpm lint && pnpm typecheck
git add src/components/chat/chat-drawer.tsx
git commit -m "feat(chat): show the active principle in the drawer header"
```

---

## Task 6: E2E — heading updates and history survives

**Files:**
- Create: `tests/e2e/wizard-assistant-heading.spec.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/e2e/wizard-assistant-heading.spec.ts`:

```typescript
import { expect, test } from "@playwright/test";

/**
 * E2E: the assistant heading tracks the active principle, and stepping
 * forward does not reset the conversation.
 *
 * The chat drawer lives outside the paged form content, so navigation must
 * not remount it. This asserts that the user's own message survives a step
 * change — no AI response is awaited, so the test does not depend on model
 * latency or availability.
 *
 * DOM structure (from source):
 *   - Drawer: <aside id="chat-drawer">, header <h2> + optional <p>
 *   - Textarea: [data-slot="input-group-control"]
 *   - Messages: div[data-role="user"]
 */
test.describe("Assistant heading follows the active principle", () => {
  test("updates on step change and keeps conversation history", async ({
    page,
  }) => {
    await page.goto("/sv/form/wizard-hcg-self-assessment/form");

    const drawer = page.locator("#chat-drawer");
    await expect(drawer).toBeVisible();
    const header = drawer.locator("header");

    // Intro step: neutral heading only, no principle line
    await expect(header.getByRole("heading", { level: 2 })).toHaveText(
      "AI-assistent",
    );
    await expect(header.getByText(/Princip/)).toHaveCount(0);

    // Start a conversation on the intro step
    const textarea = drawer.locator('[data-slot="input-group-control"]');
    await textarea.fill("Vad betyder den här frågan?");
    await textarea.press("Enter");
    const userMessage = page.locator('[data-role="user"]').first();
    await expect(userMessage).toBeVisible({ timeout: 10_000 });

    // Fill the required context fields so forward navigation is allowed
    await page
      .getByLabel("Vad handlar ditt initiativ om?")
      .fill("En medborgarportal för digitala tjänster.");
    await page
      .getByLabel("Vem är tjänsten eller produkten till för?")
      .fill("Invånare som ansöker om bygglov.");
    await page
      .getByLabel("Vad är din roll i organisationen?")
      .fill("Chef för digitala tjänster.");

    await page.getByRole("button", { name: "Nästa - Princip 1" }).click();

    // Heading now names principle 1
    await expect(
      header.getByText("Princip 1 — Sätt mänskliga behov och vardagsliv i centrum"),
    ).toBeVisible();
    // The neutral title is still the drawer's accessible name
    await expect(header.getByRole("heading", { level: 2 })).toHaveText(
      "AI-assistent",
    );

    // History survived the step change
    await expect(userMessage).toBeVisible();
    await expect(userMessage).toContainText("Vad betyder den här frågan?");
  });
});
```

- [ ] **Step 2: Run it to verify it passes against the implementation**

Run: `pnpm test:e2e --grep "Assistant heading"`

Expected: PASS. (Tasks 4–5 are already implemented, so this test is written last as a regression guard rather than red-first. If it fails on the `getByLabel` calls, check the rendered label text with `pnpm test:e2e --grep "Assistant heading" --headed` — the field labels come from `src/forms/hcg-self-assessment/messages/sv.json` under `fields.*.label`.)

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/wizard-assistant-heading.spec.ts
git commit -m "test(e2e): assert assistant heading tracks principle and keeps history"
```

---

## Task 7: Final verification

- [ ] **Step 1: Full check**

```bash
pnpm lint:check && pnpm typecheck && pnpm test && pnpm test:e2e --grep-invert @smoke
```

Expected: all pass. Report any failure with its output rather than working around it.

- [ ] **Step 2: Confirm the prompt shape by eye**

Add a temporary log or use an existing debug path to print the assembled system messages for `wizard-hcg-self-assessment` at step 3, and confirm the order reads: base prompt → `## Form Information` → `## Form Pages` (page list with `Principle N` labels and `Covers:` lines, no step) → `## Available Fields` → `## Active Page` (`Current Page: 3 (Principle 2 — …)`) → `## Current Field State`. Remove the temporary log before finishing.

- [ ] **Step 3: Push the branch**

```bash
git push -u origin HCG-5
```

---

## Acceptance criteria coverage

| AC | Covered by |
|----|------------|
| 1. Heading updates from the active step/principle | Task 4 (component), Task 5 (wiring), Task 6 (e2e) |
| 2. Updates on step change without losing history | Structural — the drawer sits outside paged content; locked in by Task 6 |
| 3. Neutral default when no principle is active | Task 4 tests 2 and 3, Task 6 first assertion |
| 4. Headings come from form config / translations | Task 4 Step 1 (`chat.contextHeading`) plus `forms.numbering.principle` and `WizardPage.title` |
| 5. Model context contains the active step and guides from it | Task 2 (`## Active Page` with the principle label), Task 3 (descriptions + framing rule), Task 7 Step 2 |
