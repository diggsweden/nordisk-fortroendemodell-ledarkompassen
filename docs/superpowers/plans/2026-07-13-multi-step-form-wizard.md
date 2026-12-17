# Multi-Step Form Wizard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn section-based forms into multi-page wizards with per-page validation, a breadcrumb page indicator with error/suggestion badges, and full LLM awareness of pages (context + navigateForm + cross-page edit notifications). Validated on a NEW form `wizard-hcg-self-assessment` — a copy of hcg-self-assessment with a new id prefix. **The original hcg-self-assessment form is not modified at all.**

**Architecture:** Sections become first-class in the form definition (`sections` array on `defineForm`), every field declares its `sectionKey` in registry metadata, and page numbers are *derived* — never hand-written. One shared derivation util feeds: server prompt context, client wizard rendering, per-page `trigger()` validation, superRefine grouping, and tool output enrichment. All pages stay mounted (inactive pages get `display:none` via a `hidden`-only class) so field handlers, RHF registration, and pending suggestions survive page switches. Forms without `sections` are untouched (ai-risk-assessment keeps the legacy single-page render path).

**Tech Stack:** Next.js 16, TypeScript, Zod v4 (`.register(formRegistry, ...)`), React Hook Form (single `useForm`, full-schema `zodResolver`, `trigger(fields)` per page), Vercel AI SDK v7 client tools, next-intl, Vitest + @testing-library/react, Tailwind.

**Working directory:** all paths below are relative to `formsurf/` (e.g. `src/lib/form-wizard.ts` = `/home/kevin/Projects/digg-project/formsurf/src/lib/form-wizard.ts`). Run all commands from `formsurf/`.

**Model hints for subagent dispatch:** tasks marked `[mechanical]` can run on haiku; `[moderate]` on sonnet; unmarked tasks are core logic — use the strongest available model.

**Verification commands:**
- Unit tests: `pnpm vitest run <path>` (or `pnpm test` for all)
- Lint: `pnpm lint:check`
- Types: `pnpm exec tsc --noEmit`

---

## Design decisions (locked)

1. **Page membership derived from `sectionKey`.** Field meta gets no page numbers. Form defines ordered `sections`; optional `pages` groups section keys into pages (default: one page per section).
2. **Keep all pages mounted.** Inactive page wrapper gets `className="hidden"` (only class → `display:none`, removed from tab order and a11y tree). Never unmount: unmounting would unregister `FieldHandler`s, drop pending suggestions (component `useState`), and hide fields from `getFieldState()`.
3. **Per-page validation gates forward movement.** `next()`/forward `goToPage()` call `form.trigger(currentPageFieldIds)`. Backward navigation is always free. Forward jumps validate only the *current* page (skipped pages hold optional fields; final submit validates everything).
4. **Post-submit error badges.** Final submit runs full-schema validation; page indicator badges any page whose fields have errors. Both mechanisms coexist.
5. **LLM cross-page edits allowed, visibility enforced.** Two channels: (a) prompt context lists pages + per-field `Page: N`; (b) `editFields` output enriched with `page`/`currentPage` per edit, so the model reliably narrates "I suggested a change on page 1, which you've already passed". Prompt guidance requires explicit notification for edits on pages before the current one.
6. **`navigateForm` executor** implements next/previous/goto against the wizard context; forward moves are validation-gated and return errors to the model when blocked.
7. **All-or-nothing superRefine** derives its section→fields map from the schema registry (kills the duplicated hand-written map). The context section is excluded via an explicit colocated const.
8. **Legacy path untouched.** `FormContent` without `pages` renders exactly as today (sentinel section headers + `numberingMap`). ai-risk-assessment AND the original hcg-self-assessment behavior do not change.
9. **Validation form is a thin copy.** `wizard-hcg-self-assessment` gets its own `schema.ts` (fields identical + `sectionKey` on every field + derived superRefine) and `form.ts` (new id + `sections`). It REUSES the original form's analyze/report modules and messages JSON via direct imports — no duplication of pipeline code or translations. Known limitation: its ChromaDB collection `wizard-hcg-self-assessment-docs` doesn't exist, so `searchKnowledge` returns empty and post-submit analysis retrieval is degraded — acceptable for wizard validation, out of scope to ingest.

## File structure

| File | Change | Responsibility |
|---|---|---|
| `src/forms/types.ts` | modify | `FormSectionDef`, `sections`/`pages` on `Form` + `FormDefinition` |
| `src/lib/form-wizard.ts` | create | Pure page derivation: `buildWizardPages`, `buildFieldPageMap`, `WizardPage` |
| `src/lib/form-wizard.test.ts` | create | Unit tests for derivation + invariants |
| `src/lib/schemas/types.ts` | modify | `getSectionFieldMap`, `sectionKey` on `BaseResolvedFieldMeta` |
| `src/lib/schemas/section-fields.test.ts` | create | Tests for `getSectionFieldMap` |
| `src/lib/form-utils.ts` | modify | `sectionKey` passthrough, `prepareWizardPages` |
| `src/lib/form-utils.test.ts` | modify | Tests for the above |
| `src/forms/form-ids.ts` | modify | Add `wizard-hcg-self-assessment` id |
| `src/forms/index.ts` | modify | Register the new form |
| `src/forms/wizard-hcg-self-assessment/schema.ts` | create | Copy of hcg schema: `sectionKey` on all 25 fields, derived superRefine |
| `src/forms/wizard-hcg-self-assessment/schema.test.ts` | create | All-or-nothing regression tests |
| `src/forms/wizard-hcg-self-assessment/form.ts` | create | New id, `sections` array, reuses hcg analyze/report/messages via imports |
| `src/lib/effect/services/FormService.ts` | modify | Pages block, per-field `Page:` lines, multi-page guidance |
| `src/lib/effect/services/FormService.test.ts` | create/modify | Prompt content tests |
| `src/lib/ai/tools/types.ts` | modify | `WizardToolApi`, `ClientToolContext`, async executor, `page`/`currentPage` on success result |
| `src/lib/ai/tools/editFields/client.tsx` | modify | Page enrichment |
| `src/lib/ai/tools/editFields/client.test.tsx` | create/modify | Enrichment tests |
| `src/lib/ai/tools/highlightFields/client.tsx` | modify | Signature only (ctx rename) |
| `src/lib/ai/tools/navigateForm/client.tsx` | modify | Real implementation |
| `src/lib/ai/tools/navigateForm/client.test.tsx` | create | Executor tests |
| `src/hooks/use-wizard.tsx` | create | `WizardProvider`, `useWizard`, `useOptionalWizard` |
| `src/hooks/use-wizard.test.tsx` | create | Hook tests with RHF wrapper |
| `src/hooks/use-suggestion-review.tsx` | modify | Expose `pendingFieldIds` state |
| `src/components/chat/chat-provider.tsx` | modify | `currentStep` in body, wizard in tool ctx, await executor |
| `src/components/form/wizard-nav.tsx` | create | Page indicator + prev/next buttons + badges |
| `src/components/form/form-content.tsx` | modify | Wizard render mode (pages prop) |
| `src/app/[locale]/form/[formId]/form/page.tsx` | modify | `prepareWizardPages` + `WizardProvider` wiring |
| `src/messages/{en,sv,no,da,fi,is}.json` | modify | `wizard.*` strings |

---

### Task 1: Wizard structure types + derivation util

**Files:**
- Modify: `src/forms/types.ts`
- Create: `src/lib/form-wizard.ts`
- Test: `src/lib/form-wizard.test.ts`

- [ ] **Step 1: Add section types to `src/forms/types.ts`**

Insert after the `AIConfiguration` type (after line 55):

```typescript
/**
 * A form section — a titled group of fields.
 *
 * `key` must match the `sectionKey` registered on the section's fields
 * (it is itself a translation key, e.g. "sections.prompt-1").
 */
export type FormSectionDef = {
  /** Section key — matches field meta `sectionKey`; also the title translation key */
  key: string;
  /** Info tooltip translation key (rendered next to the section title) */
  descriptionKey?: string;
  /**
   * Whether this section participates in "Principle X of Y" numbering.
   * @default true
   */
  numbered?: boolean;
};
```

Add to BOTH the `Form` type (after `suggestions`) and the `FormDefinition` type (after `suggestions`):

```typescript
  /**
   * Ordered section definitions. When present, the form renders as a
   * multi-page wizard. Every field in the schema must then declare a
   * `sectionKey` matching one of these keys.
   */
  sections?: FormSectionDef[];
  /**
   * Groups section keys into wizard pages. Each inner array is one page.
   * Every section key must appear exactly once.
   * @default one page per section
   */
  pages?: string[][];
```

- [ ] **Step 2: Write failing tests for the derivation util**

Create `src/lib/form-wizard.test.ts`:

```typescript
import { describe, expect, it } from "vitest";

import type { FormSectionDef } from "@/forms/types";
import { buildFieldPageMap, buildWizardPages } from "./form-wizard";

const t = (key: string) => `T(${key})`;

const sections: FormSectionDef[] = [
  { key: "sections.context", numbered: false },
  { key: "sections.prompt-1", descriptionKey: "sections.descriptions.prompt-1" },
  { key: "sections.prompt-2", descriptionKey: "sections.descriptions.prompt-2" },
];

const fields = [
  { id: "project-description", sectionKey: "sections.context" },
  { id: "target-audience", sectionKey: "sections.context" },
  { id: "q1", sectionKey: "sections.prompt-1" },
  { id: "q2", sectionKey: "sections.prompt-1" },
  { id: "q3", sectionKey: "sections.prompt-2" },
];

describe("buildWizardPages", () => {
  it("defaults to one page per section, in section order", () => {
    const pages = buildWizardPages({ fields, sections, t });

    expect(pages).toHaveLength(3);
    expect(pages[0]).toMatchObject({
      page: 1,
      title: "T(sections.context)",
      numberedIndex: null,
      numberedTotal: 2,
      fieldIds: ["project-description", "target-audience"],
    });
    expect(pages[1]).toMatchObject({
      page: 2,
      title: "T(sections.prompt-1)",
      description: "T(sections.descriptions.prompt-1)",
      numberedIndex: 1,
      numberedTotal: 2,
      fieldIds: ["q1", "q2"],
    });
    expect(pages[2]).toMatchObject({ page: 3, numberedIndex: 2 });
  });

  it("groups multiple sections onto one page via explicit pages", () => {
    const pages = buildWizardPages({
      fields,
      sections,
      pages: [["sections.context"], ["sections.prompt-1", "sections.prompt-2"]],
      t,
    });

    expect(pages).toHaveLength(2);
    expect(pages[1].fieldIds).toEqual(["q1", "q2", "q3"]);
    expect(pages[1].sections.map((s) => s.key)).toEqual([
      "sections.prompt-1",
      "sections.prompt-2",
    ]);
    // Page title falls back to the first section's title
    expect(pages[1].title).toBe("T(sections.prompt-1)");
  });

  it("preserves schema field order within a section", () => {
    const shuffled = [fields[2], fields[0], fields[3], fields[1], fields[4]];
    const pages = buildWizardPages({ fields: shuffled, sections, t });
    // Field order within a page follows input (schema) order
    expect(pages[0].fieldIds).toEqual(["project-description", "target-audience"]);
    expect(pages[1].fieldIds).toEqual(["q1", "q2"]);
  });

  it("throws when a field has no sectionKey", () => {
    expect(() =>
      buildWizardPages({ fields: [{ id: "orphan" }], sections, t }),
    ).toThrow(/orphan.*sectionKey/);
  });

  it("throws when a field references an unknown section", () => {
    expect(() =>
      buildWizardPages({
        fields: [{ id: "x", sectionKey: "sections.nope" }],
        sections,
        t,
      }),
    ).toThrow(/sections\.nope/);
  });

  it("throws when pages reference an unknown section key", () => {
    expect(() =>
      buildWizardPages({ fields, sections, pages: [["sections.nope"]], t }),
    ).toThrow(/sections\.nope/);
  });

  it("throws when a section is missing from pages or duplicated", () => {
    expect(() =>
      buildWizardPages({ fields, sections, pages: [["sections.context"]], t }),
    ).toThrow(/exactly once/);
    expect(() =>
      buildWizardPages({
        fields,
        sections,
        pages: [
          ["sections.context", "sections.prompt-1"],
          ["sections.prompt-1", "sections.prompt-2"],
        ],
        t,
      }),
    ).toThrow(/exactly once/);
  });
});

describe("buildFieldPageMap", () => {
  it("maps every field id to its page", () => {
    const pages = buildWizardPages({ fields, sections, t });
    const map = buildFieldPageMap(pages);

    expect(map.get("q1")?.page).toBe(2);
    expect(map.get("project-description")?.page).toBe(1);
    expect(map.get("missing")).toBeUndefined();
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm vitest run src/lib/form-wizard.test.ts`
Expected: FAIL — cannot resolve `./form-wizard`.

- [ ] **Step 4: Implement `src/lib/form-wizard.ts`**

```typescript
/**
 * Wizard page derivation — the single source of truth for which page a
 * field is on.
 *
 * Pages are DERIVED from section membership (`sectionKey` in field meta)
 * plus the form's ordered `sections` definition. Page numbers are never
 * written by hand. Consumers: server prompt context (FormService), client
 * wizard rendering (FormContent/WizardNav), per-page validation
 * (useWizard), and AI tool output enrichment (editFields/navigateForm).
 */

import type { FormSectionDef } from "@/forms/types";

/** A resolved section on a wizard page. */
export type WizardPageSection = {
  key: string;
  title: string;
  description?: string;
  numbered: boolean;
  fieldIds: string[];
};

/** A resolved, serializable wizard page (safe to pass to Client Components). */
export type WizardPage = {
  /** 1-based page number */
  page: number;
  /** Display title — the first section's resolved title */
  title: string;
  /** Info tooltip for the page (first section's description) */
  description?: string;
  /** 1-based position among numbered pages, null when the page is unnumbered */
  numberedIndex: number | null;
  /** Total count of numbered pages in the form */
  numberedTotal: number;
  sections: WizardPageSection[];
  /** All field ids on this page, in schema order */
  fieldIds: string[];
};

type FieldRef = { id: string; sectionKey?: string };

type BuildWizardPagesOptions = {
  /** Fields in schema order (id + registered sectionKey) */
  fields: FieldRef[];
  /** Ordered section definitions from the form */
  sections: FormSectionDef[];
  /** Optional page grouping (arrays of section keys); default one page per section */
  pages?: string[][];
  /** Translator resolving section title/description keys */
  t: (key: string) => string;
};

/**
 * Derive wizard pages from section definitions and field membership.
 *
 * Invariants (throw on violation — these are form-definition bugs):
 * - every field declares a `sectionKey` that exists in `sections`
 * - `pages`, when given, contains every section key exactly once
 */
export function buildWizardPages(
  options: BuildWizardPagesOptions,
): WizardPage[] {
  const { fields, sections, t } = options;
  const sectionKeys = new Set(sections.map((s) => s.key));

  // Validate field membership and group field ids by section (schema order).
  const fieldsBySection = new Map<string, string[]>();
  for (const field of fields) {
    if (!field.sectionKey) {
      throw new Error(
        `Field "${field.id}" has no sectionKey but the form defines sections`,
      );
    }
    if (!sectionKeys.has(field.sectionKey)) {
      throw new Error(
        `Field "${field.id}" references unknown section "${field.sectionKey}"`,
      );
    }
    const list = fieldsBySection.get(field.sectionKey) ?? [];
    list.push(field.id);
    fieldsBySection.set(field.sectionKey, list);
  }

  // Resolve page grouping — default: one page per section.
  const grouping = options.pages ?? sections.map((s) => [s.key]);

  const seen = new Map<string, number>();
  for (const group of grouping) {
    for (const key of group) {
      if (!sectionKeys.has(key)) {
        throw new Error(`pages references unknown section "${key}"`);
      }
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  for (const key of sectionKeys) {
    if ((seen.get(key) ?? 0) !== 1) {
      throw new Error(
        `Section "${key}" must appear exactly once in pages (found ${seen.get(key) ?? 0} times)`,
      );
    }
  }

  const sectionByKey = new Map(sections.map((s) => [s.key, s]));

  // A page is numbered when any of its sections is numbered.
  const pageNumbered = grouping.map((group) =>
    group.some((key) => sectionByKey.get(key)?.numbered !== false),
  );
  const numberedTotal = pageNumbered.filter(Boolean).length;

  let numberedSoFar = 0;
  return grouping.map((group, idx) => {
    const resolvedSections: WizardPageSection[] = group.map((key) => {
      const def = sectionByKey.get(key) as FormSectionDef;
      return {
        key,
        title: t(key),
        description: def.descriptionKey ? t(def.descriptionKey) : undefined,
        numbered: def.numbered !== false,
        fieldIds: fieldsBySection.get(key) ?? [],
      };
    });

    const numbered = pageNumbered[idx];
    if (numbered) numberedSoFar += 1;

    return {
      page: idx + 1,
      title: resolvedSections[0].title,
      description: resolvedSections[0].description,
      numberedIndex: numbered ? numberedSoFar : null,
      numberedTotal,
      sections: resolvedSections,
      fieldIds: resolvedSections.flatMap((s) => s.fieldIds),
    };
  });
}

/** Index pages by field id for O(1) "which page is this field on" lookups. */
export function buildFieldPageMap(pages: WizardPage[]): Map<string, WizardPage> {
  const map = new Map<string, WizardPage>();
  for (const page of pages) {
    for (const fieldId of page.fieldIds) {
      map.set(fieldId, page);
    }
  }
  return map;
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm vitest run src/lib/form-wizard.test.ts`
Expected: PASS (all tests).

- [ ] **Step 6: Typecheck + commit**

```bash
pnpm exec tsc --noEmit
git add src/forms/types.ts src/lib/form-wizard.ts src/lib/form-wizard.test.ts
git commit -m "feat(wizard): section definitions on Form and page derivation util"
```

---

### Task 2: `getSectionFieldMap` schema helper `[moderate]`

**Files:**
- Modify: `src/lib/schemas/types.ts`
- Test: `src/lib/schemas/section-fields.test.ts`

- [ ] **Step 1: Write failing test**

Create `src/lib/schemas/section-fields.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { formRegistry, getSectionFieldMap } from "./types";

describe("getSectionFieldMap", () => {
  it("groups field names by their registered sectionKey, preserving order", () => {
    const schema = z.object({
      a: z.string().register(formRegistry, {
        inputType: "text",
        labelKey: "a",
        sectionKey: "sections.one",
      }),
      b: z.string().optional().register(formRegistry, {
        inputType: "text",
        labelKey: "b",
        sectionKey: "sections.two",
      }),
      c: z.string().register(formRegistry, {
        inputType: "text",
        labelKey: "c",
        sectionKey: "sections.one",
      }),
      // No sectionKey — must be excluded
      d: z.string().register(formRegistry, { inputType: "text", labelKey: "d" }),
    });

    expect(getSectionFieldMap(schema)).toEqual({
      "sections.one": ["a", "c"],
      "sections.two": ["b"],
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/lib/schemas/section-fields.test.ts`
Expected: FAIL — `getSectionFieldMap` is not exported.

- [ ] **Step 3: Implement in `src/lib/schemas/types.ts`**

Append after `getSchemaFieldMeta` (end of file):

```typescript
/**
 * Group field names by their registered `sectionKey`.
 *
 * Single source of truth for section membership — used by wizard page
 * derivation and by form-level cross-field validation (e.g. hcg's
 * all-or-nothing rule), replacing hand-maintained section→field maps.
 * Fields without a `sectionKey` are omitted.
 */
export function getSectionFieldMap(
  schema: z.ZodObject<z.ZodRawShape>,
): Record<string, string[]> {
  const result: Record<string, string[]> = {};

  for (const [name, meta] of getSchemaFieldMeta(schema)) {
    if (!meta.sectionKey) continue;
    (result[meta.sectionKey] ??= []).push(name);
  }

  return result;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/lib/schemas/section-fields.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/schemas/types.ts src/lib/schemas/section-fields.test.ts
git commit -m "feat(schemas): getSectionFieldMap helper for section membership"
```

---

### Task 3: `sectionKey` passthrough + `prepareWizardPages`

**Files:**
- Modify: `src/lib/schemas/types.ts` (resolved meta type)
- Modify: `src/lib/form-utils.ts`
- Test: `src/lib/form-utils.test.ts` (append)

- [ ] **Step 1: Write failing tests**

Append to `src/lib/form-utils.test.ts` (follow the file's existing import/mocking style; if it mocks `@/forms`, reuse that pattern for `prepareWizardPages` — hcg is a real registered form so no mock is needed when the existing tests use real forms):

```typescript
import { describe, expect, it } from "vitest";

import { prepareFieldConfigs, prepareWizardPages } from "./form-utils";

describe("sectionKey passthrough", () => {
  it("exposes raw sectionKey on resolved field configs", async () => {
    const configs = await prepareFieldConfigs("hcg-self-assessment", "en");
    const q1 = configs.find((c) => c.id === "q1-budget-for-involvement");
    expect(q1?.sectionKey).toBe("sections.prompt-1");
  });
});

describe("prepareWizardPages", () => {
  it("returns null for forms without sections", async () => {
    expect(await prepareWizardPages("ai-risk-assessment", "en")).toBeNull();
  });

  it("returns null for the original hcg form (unchanged, no sections)", async () => {
    expect(await prepareWizardPages("hcg-self-assessment", "en")).toBeNull();
  });

  it("builds pages for wizard-hcg-self-assessment (context + 8 principles)", async () => {
    const pages = await prepareWizardPages("wizard-hcg-self-assessment", "en");
    expect(pages).not.toBeNull();
    expect(pages).toHaveLength(9);
    expect(pages?.[0].numberedIndex).toBeNull();
    expect(pages?.[1].numberedIndex).toBe(1);
    expect(pages?.[8].numberedIndex).toBe(8);
    expect(pages?.[8].numberedTotal).toBe(8);
    // Every schema field lands on exactly one page
    const allIds = pages?.flatMap((p) => p.fieldIds) ?? [];
    expect(allIds).toHaveLength(25);
    expect(new Set(allIds).size).toBe(25);
  });
});
```

Note: the `wizard-hcg-self-assessment` test depends on Tasks 4–5 (new form) to pass. Write it now, implement `prepareWizardPages` now, and expect that one assertion block to go green only after Task 5. The `null` tests and the `sectionKey` passthrough test pass immediately (`q1-budget-for-involvement` already carries `sectionKey` today as a sentinel).

- [ ] **Step 2: Add `sectionKey` to resolved meta**

In `src/lib/schemas/types.ts`, `BaseResolvedFieldMeta` (around line 140), add after `aiHint?: string;`:

```typescript
  /** Raw section key (translation key) — used for wizard page grouping */
  sectionKey?: string;
```

In `src/lib/form-utils.ts`, `buildFieldConfigs` `baseConfig` (around line 107), add after `gridColumn: meta.gridColumn,`:

```typescript
      sectionKey: meta.sectionKey,
```

- [ ] **Step 3: Implement `prepareWizardPages` in `src/lib/form-utils.ts`**

Add imports at top:

```typescript
import { buildWizardPages, type WizardPage } from "@/lib/form-wizard";
```

Append after `prepareFieldConfigs`:

```typescript
/**
 * Build resolved wizard pages for a form, or null when the form does not
 * define sections (single-page form).
 *
 * Server-side only companion to prepareFieldConfigs — resolves section
 * titles/descriptions through the form's translator. The result is
 * serializable and safe to pass to Client Components.
 */
export async function prepareWizardPages(
  formId: string,
  locale: string,
): Promise<WizardPage[] | null> {
  const form = getFormById(formId, locale);
  if (!form) {
    throw new Error(
      `Form "${formId}" not found or does not support locale "${locale}"`,
    );
  }
  if (!form.sections || form.sections.length === 0) {
    return null;
  }

  const t = await createFormTranslator(locale, formId);
  const fieldConfigs = buildFieldConfigs(form.schema, t);

  return buildWizardPages({
    fields: fieldConfigs.map((c) => ({ id: c.id, sectionKey: c.sectionKey })),
    sections: form.sections,
    pages: form.pages,
    t,
  });
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run src/lib/form-utils.test.ts`
Expected: `sectionKey passthrough` and `returns null` PASS; the hcg 9-page test FAILS until Task 5 (leave it — it is the acceptance test for Tasks 4–5).

- [ ] **Step 5: Typecheck + commit**

```bash
pnpm exec tsc --noEmit
git add src/lib/schemas/types.ts src/lib/form-utils.ts src/lib/form-utils.test.ts
git commit -m "feat(wizard): sectionKey passthrough and prepareWizardPages"
```

---

### Task 4: New validation form — copied schema with `sectionKey` everywhere `[moderate]`

**The original `src/forms/hcg-self-assessment/` is NOT touched in this task or anywhere else in this plan.**

**Files:**
- Modify: `src/forms/form-ids.ts`
- Create: `src/forms/wizard-hcg-self-assessment/schema.ts` (copy of hcg schema + changes below)
- Test: `src/forms/wizard-hcg-self-assessment/schema.test.ts`

- [ ] **Step 0: Register the id and copy the schema**

In `src/forms/form-ids.ts`:

```typescript
export const FORM_IDS = [
  "ai-risk-assessment",
  "hcg-self-assessment",
  "wizard-hcg-self-assessment",
] as const;
```

Copy `src/forms/hcg-self-assessment/schema.ts` to `src/forms/wizard-hcg-self-assessment/schema.ts`. Rename exports: `hcgSelfAssessmentSchema` → `wizardHcgSelfAssessmentSchema`, `HCGSelfAssessmentFormData` → `WizardHcgSelfAssessmentFormData`. All field names, enums, labels, translation keys stay identical (translations are reused from the original form in Task 5).

- [ ] **Step 1: Write failing regression tests**

Create `src/forms/wizard-hcg-self-assessment/schema.test.ts`:

```typescript
import { describe, expect, it } from "vitest";

import { getSectionFieldMap } from "@/lib/schemas/types";
import {
  wizardHcgBaseSchemaForTests,
  wizardHcgSelfAssessmentSchema,
} from "./schema";

const validContext = {
  "project-description": "A digital service",
  "target-audience": "Citizens",
  "role-in-organization": "CTO",
};

describe("wizardHcgSelfAssessmentSchema all-or-nothing sections", () => {
  it("accepts fully blank principles", () => {
    const result = wizardHcgSelfAssessmentSchema.safeParse(validContext);
    expect(result.success).toBe(true);
  });

  it("accepts a fully answered principle", () => {
    const result = wizardHcgSelfAssessmentSchema.safeParse({
      ...validContext,
      "q3-message-testing": "4",
      "q4-plain-language": "5",
    });
    expect(result.success).toBe(true);
  });

  it("rejects a partially answered principle, flagging unanswered fields", () => {
    const result = wizardHcgSelfAssessmentSchema.safeParse({
      ...validContext,
      "q3-message-testing": "4",
      // q4-plain-language missing — same section
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((i) => i.path[0]);
    expect(paths).toContain("q4-plain-language");
  });

  it("does not apply all-or-nothing to the context section", () => {
    // Context fields are individually required — missing one must yield a
    // required error on that field, not an all-or-nothing message.
    const result = wizardHcgSelfAssessmentSchema.safeParse({
      "project-description": "x",
      "target-audience": "y",
      // role-in-organization missing
    });
    expect(result.success).toBe(false);
  });
});

describe("wizard-hcg section membership", () => {
  it("every field declares a sectionKey (derived map covers all 25 fields)", () => {
    // Access the inner object schema through the refined schema's shape
    const map = getSectionFieldMap(
      // superRefine wraps the object, so the schema module exports the
      // base object for shape introspection.
      wizardHcgBaseSchemaForTests,
    );
    const all = Object.values(map).flat();
    expect(all).toHaveLength(25);
    expect(map["sections.prompt-1"]).toEqual([
      "q1-budget-for-involvement",
      "q2-end-to-end-ownership",
      "q17-data-driven-decisions",
    ]);
    expect(map["sections.prompt-8"]).toEqual([
      "q20-service-explanation",
      "q21-readability-practices",
      "q22-privacy-info-available",
      "q18-user-opt-out",
    ]);
  });
});

```

- [ ] **Step 2: Run tests to verify current state**

Run: `pnpm vitest run src/forms/wizard-hcg-self-assessment/schema.test.ts`
Expected: FAIL — `wizardHcgBaseSchemaForTests` not exported; membership test fails (only sentinel fields have `sectionKey` in the copied file).

- [ ] **Step 3: Restructure the copied `schema.ts`**

Three changes:

**(a)** Split object from refinement so the base object is introspectable:

```typescript
const baseSchema = z.object({
  // ... all 25 fields, unchanged except (b) below ...
});

/** Exported for tests and tooling that need shape introspection. */
export const wizardHcgBaseSchemaForTests = baseSchema;

/** Sections exempt from all-or-nothing (individually required fields). */
const ALL_OR_NOTHING_EXCLUDED = new Set(["sections.context"]);

export const wizardHcgSelfAssessmentSchema = baseSchema.superRefine((data, ctx) => {
  // Derive section membership from the registry — single source of truth,
  // replaces the old hand-maintained sectionFields map.
  const sectionFields = getSectionFieldMap(baseSchema);
  const record = data as Record<string, unknown>;

  for (const [sectionKey, fields] of Object.entries(sectionFields)) {
    if (ALL_OR_NOTHING_EXCLUDED.has(sectionKey)) continue;

    const answered = fields.filter(
      (f) => record[f] !== undefined && record[f] !== null,
    );
    const unanswered = fields.filter(
      (f) => record[f] === undefined || record[f] === null,
    );

    if (answered.length > 0 && unanswered.length > 0) {
      for (const field of unanswered) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message:
            "Please answer all questions in this principle, or leave the entire principle blank.",
        });
      }
    }
  }
});
```

Import `getSectionFieldMap` from `@/lib/schemas` (or `@/lib/schemas/types` — match the file's existing `formRegistry` import path). **Delete** the old `sectionFields` const (lines 25–55).

**(b)** Add `sectionKey` to every field's `.register()` metadata and **remove** all `sectionDescriptionKey` entries (descriptions move to the form's `sections` in Task 5). Exact mapping (matches the old map plus context):

| sectionKey | fields |
|---|---|
| `sections.context` | `project-description`, `target-audience`, `role-in-organization` |
| `sections.prompt-1` | `q1-budget-for-involvement`, `q2-end-to-end-ownership`, `q17-data-driven-decisions` |
| `sections.prompt-2` | `q3-message-testing`, `q4-plain-language` |
| `sections.prompt-3` | `q5-journey-owner-mandate`, `q6-no-repeat-information`, `q7-consistent-experience` |
| `sections.prompt-4` | `q8-data-reuse-extent`, `q9-legal-competence`, `q10-data-quality-budget` |
| `sections.prompt-5` | `q11-upfront-transparency`, `q12-human-checks`, `q13-journey-owner-budget` |
| `sections.prompt-6` | `q14-stakeholder-cooperation`, `q15-offline-routes` |
| `sections.prompt-7` | `q16-innovation-function`, `q19-future-scenarios` |
| `sections.prompt-8` | `q20-service-explanation`, `q21-readability-practices`, `q22-privacy-info-available`, `q18-user-opt-out` |

Pattern per field (example for `q2-end-to-end-ownership`, which previously had no sectionKey):

```typescript
    "q2-end-to-end-ownership": z
      .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
      .optional()
      .register(formRegistry, {
        inputType: "radio",
        optionsColumns: 1,
        labelKey: "fields.q2-end-to-end-ownership.label",
        descriptionKey: "fields.q2-end-to-end-ownership.description",
        sectionKey: "sections.prompt-1",
        aiHint: "...unchanged...",
        options: [/* unchanged */],
      }),
```

Fields that already carry `sectionKey` (q1, q3, q5, q8, q11, q14, q16, q20, project-description) keep it; delete their `sectionDescriptionKey` line. `target-audience` and `role-in-organization` gain `sectionKey: "sections.context"`.

**(c)** Update the file's doc comment to say this is the wizard validation copy of the HCG schema with derived section membership, and add the type export rename: `export type WizardHcgSelfAssessmentFormData = z.infer<typeof wizardHcgSelfAssessmentSchema>;`

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run src/forms/wizard-hcg-self-assessment/schema.test.ts`
Expected: PASS (all).

- [ ] **Step 5: Run full test suite to catch regressions**

Run: `pnpm vitest run`
Expected: PASS — the original hcg form is untouched, so no legacy-path regressions are possible. (The new form is not yet registered in `src/forms/index.ts`; that happens in Task 5.)

- [ ] **Step 6: Commit**

```bash
git add src/forms/form-ids.ts src/forms/wizard-hcg-self-assessment
git commit -m "feat(wizard-hcg): validation form schema with sectionKey on all fields"
```

---

### Task 5: New form definition + registration `[mechanical]`

**Files:**
- Create: `src/forms/wizard-hcg-self-assessment/form.ts`
- Modify: `src/forms/index.ts`

- [ ] **Step 1: Create `form.ts`**

Copy `src/forms/hcg-self-assessment/form.ts` to `src/forms/wizard-hcg-self-assessment/form.ts`, then apply these changes (everything else — the full `aiConfiguration.systemPrompt`, `temperature`, `tools`, `suggestions` — stays a verbatim copy):

```typescript
// Imports: reuse the original form's pipeline modules directly (no copies).
import { defineForm } from "../types";
import { analyze } from "../hcg-self-assessment/analyze";
import { HCGSelfAssessmentReport } from "../hcg-self-assessment/report-component";
import { AnalysisReportPDF } from "../hcg-self-assessment/report-pdf";
import { wizardHcgSelfAssessmentSchema } from "./schema";

export const wizardHcgSelfAssessmentForm = defineForm({
  id: "wizard-hcg-self-assessment",
  nameKey: "hcg-self-assessment.name",
  descriptionKey: "hcg-self-assessment.description",
  schema: wizardHcgSelfAssessmentSchema,
  sections: [
    { key: "sections.context", numbered: false },
    { key: "sections.prompt-1", descriptionKey: "sections.descriptions.prompt-1" },
    { key: "sections.prompt-2", descriptionKey: "sections.descriptions.prompt-2" },
    { key: "sections.prompt-3", descriptionKey: "sections.descriptions.prompt-3" },
    { key: "sections.prompt-4", descriptionKey: "sections.descriptions.prompt-4" },
    { key: "sections.prompt-5", descriptionKey: "sections.descriptions.prompt-5" },
    { key: "sections.prompt-6", descriptionKey: "sections.descriptions.prompt-6" },
    { key: "sections.prompt-7", descriptionKey: "sections.descriptions.prompt-7" },
    { key: "sections.prompt-8", descriptionKey: "sections.descriptions.prompt-8" },
  ],
  aiConfiguration: {
    /* verbatim copy from the original form.ts */
  },
  analysisConfiguration: {
    analyze,
    ReportComponent: HCGSelfAssessmentReport,
    ReportPDF: AnalysisReportPDF,
  },
  // Reuse the original form's translation files — the copy is intentionally
  // identical in content, only the wizard structure differs.
  messages: {
    en: () => import("../hcg-self-assessment/messages/en.json"),
    no: () => import("../hcg-self-assessment/messages/no.json"),
    sv: () => import("../hcg-self-assessment/messages/sv.json"),
    fi: () => import("../hcg-self-assessment/messages/fi.json"),
    da: () => import("../hcg-self-assessment/messages/da.json"),
    is: () => import("../hcg-self-assessment/messages/is.json"),
  },
  suggestions: {
    /* verbatim copy from the original form.ts */
  },
});
```

(No `pages` — default one page per section = 9 pages.)

Verify the section translation keys resolve in the reused messages: `sections.context`, `sections.prompt-1..8`, `sections.descriptions.prompt-1..8` all exist in `src/forms/hcg-self-assessment/messages/en.json` (they are used by the sentinel pattern today):

```bash
grep -o '"prompt-[0-9]"' src/forms/hcg-self-assessment/messages/en.json | sort -u
```

- [ ] **Step 2: Register in `src/forms/index.ts`**

```typescript
import { wizardHcgSelfAssessmentForm } from "./wizard-hcg-self-assessment/form";
```

and add to the registry map:

```typescript
  [wizardHcgSelfAssessmentForm.id, wizardHcgSelfAssessmentForm],
```

Note: the existing imports use the directory (`./hcg-self-assessment` resolves an `index.ts`). Check whether `src/forms/hcg-self-assessment/index.ts` exists and what it exports; the project convention says "Create only an index.ts in a subdirectory" is forbidden — import from `./wizard-hcg-self-assessment/form` directly. Do NOT create an index.ts for the new form.

- [ ] **Step 3: Run the Task 3 acceptance test**

Run: `pnpm vitest run src/lib/form-utils.test.ts`
Expected: PASS — including the wizard-hcg 9-page test that was red after Task 3.

- [ ] **Step 4: Typecheck + commit**

```bash
pnpm exec tsc --noEmit
git add src/forms/wizard-hcg-self-assessment/form.ts src/forms/index.ts
git commit -m "feat(wizard-hcg): register wizard validation form with sections"
```

---

### Task 6: FormService — pages in prompt context

**Files:**
- Modify: `src/lib/effect/services/FormService.ts`
- Test: `src/lib/effect/services/FormService.pages.test.ts` (create; if a `FormService.test.ts` already exists, append there instead)

- [ ] **Step 1: Write failing test**

Create `src/lib/effect/services/FormService.pages.test.ts`:

```typescript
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
      FormService.buildPromptContext({
        form,
        fieldState: {},
        currentStep: 3,
        locale: "en",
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
      FormService.buildPromptContext({ form, fieldState: {}, locale: "en" }),
    );

    const all = result.systemPrompt.map((m) => m.content).join("\n");
    expect(all).not.toContain("## Form Pages");
  });
});
```

Adjust the `run` helper to this repo's Effect test conventions if FormService tests exist elsewhere (check `.claude/skills/effect-ts/` patterns; `FormService.Default` is the generated layer for `Effect.Service` classes).

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/lib/effect/services/FormService.pages.test.ts`
Expected: FAIL — no "## Form Pages" in output.

- [ ] **Step 3: Implement in `FormService.ts`**

Add imports:

```typescript
import { buildFieldPageMap, type WizardPage } from "@/lib/form-wizard";
import { prepareWizardPages } from "@/lib/form-utils";
```

Change `buildSchemaContext` to accept an optional page map (signature + one extra line):

```typescript
    function buildSchemaContext(
      fieldConfigs: ResolvedFieldConfig[],
      fieldPageMap?: Map<string, WizardPage>,
    ): string {
```

and inside the loop, after the `Type:` line:

```typescript
        const page = fieldPageMap?.get(config.id);
        if (page) {
          parts.push(`  Page: ${page.page} (${page.title})`);
        }
```

Add a pages-context builder next to `buildFieldContext`:

```typescript
    /**
     * Build the multi-page context block: page list, current page, and
     * cross-page behavior rules for the assistant.
     */
    function buildPagesContext(
      pages: WizardPage[],
      currentStep: number | undefined,
    ): string {
      const lines = pages.map((p) => {
        const label =
          p.numberedIndex !== null
            ? `${p.title} (principle ${p.numberedIndex} of ${p.numberedTotal})`
            : p.title;
        const marker = p.page === currentStep ? " <- user is here" : "";
        return `- Page ${p.page}: ${label}${marker}`;
      });

      return [
        `This is a multi-step form with ${pages.length} pages:`,
        ...lines,
        currentStep !== undefined ? `Current Page: ${currentStep}` : "",
        "",
        "## Multi-Page Rules",
        "- You may suggest edits (editFields) for fields on ANY page.",
        "- When any edit targets a field on a page BEFORE the current page, you MUST explicitly tell the user which page it is on and what you suggested — they have already passed that page and will not see it otherwise.",
        "- Prefer fields on the current page unless the user asks otherwise.",
        "- Use navigateForm to move between pages when the user asks to go somewhere or wants to review a suggestion on another page. Offer navigation; do not navigate unasked.",
        "- Moving forward requires the current page to be valid; navigateForm returns an error if validation fails.",
      ]
        .filter(Boolean)
        .join("\n");
    }
```

In `buildPromptContext`, after `fieldConfigs` is resolved, build pages and thread them through:

```typescript
          const wizardPages = form.sections?.length
            ? yield* Effect.promise(() =>
                prepareWizardPages(form.id, resolvedLocale),
              )
            : null;
          const fieldPageMap = wizardPages
            ? buildFieldPageMap(wizardPages)
            : undefined;

          // Build context sections
          const schemaContext = buildSchemaContext(fieldConfigs, fieldPageMap);
          const fieldContext = buildFieldContext(fieldState);
```

And insert a pages message into `systemMessages` between "Form Information" and "Available Fields":

```typescript
            ...(wizardPages
              ? [
                  {
                    role: "system" as const,
                    content: `## Form Pages\n${buildPagesContext(wizardPages, currentStep)}`,
                  },
                ]
              : []),
```

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run src/lib/effect/services/FormService.pages.test.ts`
Expected: PASS.

- [ ] **Step 5: Typecheck + commit**

```bash
pnpm exec tsc --noEmit
git add src/lib/effect/services/FormService.ts src/lib/effect/services/FormService.pages.test.ts
git commit -m "feat(ai): page-aware prompt context with cross-page edit rules"
```

---

### Task 7: Client tool context — wizard API + async executors `[moderate]`

**Files:**
- Modify: `src/lib/ai/tools/types.ts`
- Modify: `src/lib/ai/tools/highlightFields/client.tsx` (signature only)
- Modify: `src/lib/ai/tools/editFields/client.tsx` (signature only — enrichment in Task 9)
- Modify: `src/components/chat/chat-provider.tsx` (await executor; wizard ctx wired fully in Task 12)

- [ ] **Step 1: Extend `src/lib/ai/tools/types.ts`**

Add optional page attribution to the success result (backward compatible — plain extra properties on the success variant):

```typescript
export const fieldResultSchema = z.discriminatedUnion("status", [
  z.object({
    fieldName: z.string(),
    status: z.literal("success"),
    /** Page the field is on (multi-page forms only) */
    page: z.number().optional(),
    /** Page the user was viewing when the edit was applied */
    currentPage: z.number().optional(),
  }),
  z.object({
    fieldName: z.string(),
    status: z.literal("error"),
    error: z.string(),
  }),
]);
```

Add after the `FieldHandlers` type:

```typescript
/**
 * Wizard operations exposed to client tool executors on multi-page forms.
 * Null on single-page forms.
 */
export type WizardToolApi = {
  getCurrentPage: () => number;
  getPageCount: () => number;
  /** Navigate; forward moves are validation-gated */
  goToPage: (
    page: number,
  ) => Promise<{ ok: true; page: number } | { ok: false; error: string }>;
  /** Which page a field lives on (undefined for unknown fields) */
  getFieldPage: (fieldId: string) => number | undefined;
};

/**
 * Context passed to client tool executors: field handlers plus the wizard
 * API when the form is multi-page.
 */
export type ClientToolContext = FieldHandlers & {
  wizard: WizardToolApi | null;
};
```

Replace `ClientToolExecutor`:

```typescript
export type ClientToolExecutor<TInput, TOutput> = (
  ctx: ClientToolContext,
) => (input: TInput) => TOutput | Promise<TOutput>;
```

- [ ] **Step 2: Update executor signatures (no behavior change)**

`highlightFields/client.tsx` and `editFields/client.tsx`: the factory parameter type stays inferred from `ClientToolExecutor` — rename the parameter from `handlers` to `ctx` where it is destructured, and fix internal uses (`ctx.getHandler`, `ctx.getAllFieldIds`). `navigateForm/client.tsx` gets its real implementation in Task 8 — for now only rename `_handlers` → `_ctx` so types compile.

- [ ] **Step 3: Make `onToolCall` await executors**

In `src/components/chat/chat-provider.tsx` `onToolCall` (line ~157), change:

```typescript
        const boundExecutor = executor({
          getHandler: fieldHandlers.getHandler,
          getAllFieldIds: fieldHandlers.getAllFieldIds,
          wizard: null, // wired to the real wizard API in Task 12
        });

        const output = await boundExecutor(toolCall.input as never);
```

- [ ] **Step 4: Typecheck + full unit suite**

```bash
pnpm exec tsc --noEmit
pnpm vitest run src/lib/ai
```
Expected: PASS. Fix any executor test wrappers that construct the old two-key context (add `wizard: null`).

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/tools src/components/chat/chat-provider.tsx
git commit -m "feat(ai-tools): ClientToolContext with wizard API, async executors"
```

---

### Task 8: navigateForm executor implementation

**Files:**
- Modify: `src/lib/ai/tools/navigateForm/client.tsx`
- Test: `src/lib/ai/tools/navigateForm/client.test.tsx`

- [ ] **Step 1: Write failing tests**

Create `src/lib/ai/tools/navigateForm/client.test.tsx`:

```typescript
import { describe, expect, it, vi } from "vitest";

import type { ClientToolContext, WizardToolApi } from "../types";
import { executor } from "./client";

function makeCtx(wizard: Partial<WizardToolApi> | null): ClientToolContext {
  return {
    getHandler: vi.fn(),
    getAllFieldIds: vi.fn(() => []),
    wizard: wizard
      ? {
          getCurrentPage: vi.fn(() => 2),
          getPageCount: vi.fn(() => 9),
          goToPage: vi.fn(async (page: number) => ({ ok: true as const, page })),
          getFieldPage: vi.fn(),
          ...wizard,
        }
      : null,
  };
}

describe("navigateForm executor", () => {
  it("errors on single-page forms", async () => {
    const result = await executor(makeCtx(null))({ direction: "next" });
    expect(result).toMatchObject({ status: "error" });
  });

  it("next navigates to currentPage + 1", async () => {
    const ctx = makeCtx({});
    const result = await executor(ctx)({ direction: "next" });
    expect(ctx.wizard?.goToPage).toHaveBeenCalledWith(3);
    expect(result).toEqual({ status: "success", step: 3 });
  });

  it("previous navigates to currentPage - 1", async () => {
    const ctx = makeCtx({});
    const result = await executor(ctx)({ direction: "previous" });
    expect(ctx.wizard?.goToPage).toHaveBeenCalledWith(1);
    expect(result).toEqual({ status: "success", step: 1 });
  });

  it("goto requires a step", async () => {
    const result = await executor(makeCtx({}))({ direction: "goto" });
    expect(result).toMatchObject({ status: "error" });
  });

  it("goto navigates to the given step", async () => {
    const ctx = makeCtx({});
    const result = await executor(ctx)({ direction: "goto", step: 5 });
    expect(ctx.wizard?.goToPage).toHaveBeenCalledWith(5);
    expect(result).toEqual({ status: "success", step: 5 });
  });

  it("propagates navigation errors (validation gate)", async () => {
    const ctx = makeCtx({
      goToPage: vi.fn(async () => ({
        ok: false as const,
        error: "Current page has validation errors",
      })),
    });
    const result = await executor(ctx)({ direction: "next" });
    expect(result).toEqual({
      status: "error",
      error: "Current page has validation errors",
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/lib/ai/tools/navigateForm/client.test.tsx`
Expected: FAIL — stub always returns "not implemented" error.

- [ ] **Step 3: Implement the executor**

Replace the body of `src/lib/ai/tools/navigateForm/client.tsx`:

```tsx
"use client";

/**
 * Navigate form tool - client executor.
 *
 * Moves the wizard between pages. Forward navigation is validation-gated
 * by the wizard context; failures are returned to the model as errors so
 * it can relay what blocked the move.
 */

import type { ClientToolExecutor } from "../types";
import type { NavigateFormInput, NavigateFormOutput } from "./shared";

export const executor: ClientToolExecutor<
  NavigateFormInput,
  NavigateFormOutput
> = (ctx) => async (input) => {
  if (!ctx.wizard) {
    return {
      status: "error" as const,
      error: "This form has a single page; navigation is not available.",
    };
  }

  const current = ctx.wizard.getCurrentPage();

  let target: number;
  if (input.direction === "next") {
    target = current + 1;
  } else if (input.direction === "previous") {
    target = current - 1;
  } else {
    if (input.step === undefined) {
      return {
        status: "error" as const,
        error: "direction 'goto' requires a step number.",
      };
    }
    target = input.step;
  }

  const result = await ctx.wizard.goToPage(target);
  if (!result.ok) {
    return { status: "error" as const, error: result.error };
  }
  return { status: "success" as const, step: result.page };
};
```

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run src/lib/ai/tools/navigateForm/client.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/tools/navigateForm
git commit -m "feat(ai-tools): implement navigateForm client executor"
```

---

### Task 9: editFields page enrichment

**Files:**
- Modify: `src/lib/ai/tools/editFields/client.tsx`
- Test: `src/lib/ai/tools/editFields/client.test.tsx` (append if it exists, else create)

- [ ] **Step 1: Write failing test**

Add to `src/lib/ai/tools/editFields/client.test.tsx` (reuse the `makeCtx` shape from Task 8's test, plus a mock handler):

```typescript
import { describe, expect, it, vi } from "vitest";

import type { ClientToolContext } from "../types";
import { executor } from "./client";

function makeHandler() {
  return {
    suggestEdit: vi.fn(),
    highlight: vi.fn(),
    clearHighlight: vi.fn(),
    confirmSuggestion: vi.fn(),
    rejectSuggestion: vi.fn(),
    getMetadata: vi.fn(() => ({ isHighlighted: false, editSuggestion: null })),
  };
}

describe("editFields executor — page attribution", () => {
  it("annotates each successful edit with page and currentPage", async () => {
    const handler = makeHandler();
    const ctx: ClientToolContext = {
      getHandler: vi.fn(() => handler),
      getAllFieldIds: vi.fn(() => ["q1"]),
      wizard: {
        getCurrentPage: vi.fn(() => 4),
        getPageCount: vi.fn(() => 9),
        goToPage: vi.fn(),
        getFieldPage: vi.fn(() => 2),
      },
    };

    const output = await executor(ctx)({
      edits: [{ fieldName: "q1", suggestedValue: "5", reasoning: "r" }],
    });

    expect(output.results[0]).toEqual({
      fieldName: "q1",
      status: "success",
      page: 2,
      currentPage: 4,
    });
    expect(handler.suggestEdit).toHaveBeenCalledWith("5", "r");
  });

  it("omits page attribution on single-page forms", async () => {
    const handler = makeHandler();
    const ctx: ClientToolContext = {
      getHandler: vi.fn(() => handler),
      getAllFieldIds: vi.fn(() => ["q1"]),
      wizard: null,
    };

    const output = await executor(ctx)({
      edits: [{ fieldName: "q1", suggestedValue: "5", reasoning: "r" }],
    });

    expect(output.results[0]).toEqual({ fieldName: "q1", status: "success" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/lib/ai/tools/editFields/client.test.tsx`
Expected: FAIL — no `page`/`currentPage` in output.

- [ ] **Step 3: Implement enrichment**

In `src/lib/ai/tools/editFields/client.tsx`, replace the success branch of the map:

```typescript
      handler.suggestEdit(edit.suggestedValue, edit.reasoning);

      const page = ctx.wizard?.getFieldPage(edit.fieldName);
      if (ctx.wizard && page !== undefined) {
        return {
          fieldName: edit.fieldName,
          status: "success" as const,
          page,
          currentPage: ctx.wizard.getCurrentPage(),
        };
      }
      return { fieldName: edit.fieldName, status: "success" as const };
```

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run src/lib/ai/tools/editFields/client.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/tools/editFields
git commit -m "feat(ai-tools): editFields results carry page attribution"
```

---

### Task 10: `useWizard` provider

**Files:**
- Create: `src/hooks/use-wizard.tsx`
- Test: `src/hooks/use-wizard.test.tsx`

- [ ] **Step 1: Write failing tests**

Create `src/hooks/use-wizard.test.tsx`:

```tsx
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";

import type { WizardPage } from "@/lib/form-wizard";
import { useOptionalWizard, useWizard, WizardProvider } from "./use-wizard";

const pages: WizardPage[] = [
  {
    page: 1,
    title: "Context",
    numberedIndex: null,
    numberedTotal: 2,
    sections: [
      { key: "s.ctx", title: "Context", numbered: false, fieldIds: ["name"] },
    ],
    fieldIds: ["name"],
  },
  {
    page: 2,
    title: "P1",
    numberedIndex: 1,
    numberedTotal: 2,
    sections: [{ key: "s.p1", title: "P1", numbered: true, fieldIds: ["q1"] }],
    fieldIds: ["q1"],
  },
  {
    page: 3,
    title: "P2",
    numberedIndex: 2,
    numberedTotal: 2,
    sections: [{ key: "s.p2", title: "P2", numbered: true, fieldIds: ["q2"] }],
    fieldIds: ["q2"],
  },
];

// RHF wrapper with a resolver that fails when `name` is empty — enough to
// exercise the forward-navigation validation gate without Zod.
function Wrapper({ children }: { children: ReactNode }) {
  const form = useForm({
    defaultValues: { name: "", q1: "", q2: "" },
    resolver: async (values) => {
      if (!values.name) {
        return {
          values: {},
          errors: { name: { type: "required", message: "Required" } },
        };
      }
      return { values, errors: {} };
    },
  });
  return (
    <FormProvider {...form}>
      <WizardProvider pages={pages}>{children}</WizardProvider>
    </FormProvider>
  );
}

describe("useWizard", () => {
  it("starts on page 1", () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });
    expect(result.current.currentPage).toBe(1);
    expect(result.current.pages).toHaveLength(3);
  });

  it("blocks next() while the current page is invalid", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });

    let nav: Awaited<ReturnType<typeof result.current.next>> | undefined;
    await act(async () => {
      nav = await result.current.next();
    });

    expect(nav).toMatchObject({ ok: false });
    expect(result.current.currentPage).toBe(1);
  });

  it("advances when the current page is valid", async () => {
    const { result } = renderHook(
      () => ({ wizard: useWizard(), formHelpers: undefined }),
      { wrapper: Wrapper },
    );

    // Make page 1 valid by setting the required value through goToPage's
    // own form context is not accessible here; instead validate the gate
    // via a wrapper whose resolver passes:
    // (covered by the "backward" test below and the valid-resolver test)
  });

  it("allows backward navigation without validation", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });

    // Force forward first via goToPage on an invalid page must fail...
    let nav: Awaited<ReturnType<typeof result.current.goToPage>> | undefined;
    await act(async () => {
      nav = await result.current.goToPage(3);
    });
    expect(nav).toMatchObject({ ok: false });

    // ...but backward (or same page) is always allowed.
    await act(async () => {
      nav = await result.current.goToPage(1);
    });
    expect(nav).toEqual({ ok: true, page: 1 });
  });

  it("rejects out-of-range pages", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });

    let nav: Awaited<ReturnType<typeof result.current.goToPage>> | undefined;
    await act(async () => {
      nav = await result.current.goToPage(99);
    });
    expect(nav).toMatchObject({ ok: false });
    await act(async () => {
      nav = await result.current.goToPage(0);
    });
    expect(nav).toMatchObject({ ok: false });
  });

  it("maps fields to pages", () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });
    expect(result.current.pageForField("q2")?.page).toBe(3);
    expect(result.current.pageForField("nope")).toBeUndefined();
  });
});

describe("valid form navigation", () => {
  function ValidWrapper({ children }: { children: ReactNode }) {
    const form = useForm({
      defaultValues: { name: "filled", q1: "", q2: "" },
      resolver: async (values) => ({ values, errors: {} }),
    });
    return (
      <FormProvider {...form}>
        <WizardProvider pages={pages}>{children}</WizardProvider>
      </FormProvider>
    );
  }

  it("next() and previous() move between pages", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: ValidWrapper });

    await act(async () => {
      await result.current.next();
    });
    expect(result.current.currentPage).toBe(2);

    await act(async () => {
      await result.current.previous();
    });
    expect(result.current.currentPage).toBe(1);
  });

  it("previous() on page 1 is a no-op error", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: ValidWrapper });
    let nav: Awaited<ReturnType<typeof result.current.previous>> | undefined;
    await act(async () => {
      nav = await result.current.previous();
    });
    expect(nav).toMatchObject({ ok: false });
    expect(result.current.currentPage).toBe(1);
  });
});

describe("useOptionalWizard", () => {
  it("returns null outside a WizardProvider", () => {
    const { result } = renderHook(() => useOptionalWizard());
    expect(result.current).toBeNull();
  });
});
```

Delete the placeholder `it("advances when the current page is valid", ...)` stub when writing the file — the `valid form navigation` describe covers it.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/hooks/use-wizard.test.tsx`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement `src/hooks/use-wizard.tsx`**

```tsx
"use client";

/**
 * WizardProvider - multi-page form state on top of a single RHF form.
 *
 * All pages stay MOUNTED at all times (inactive pages are display:none).
 * This provider only tracks which page is visible and gates forward
 * navigation on current-page validity via form.trigger().
 *
 * Navigation rules:
 * - backward (or same page): always allowed
 * - forward (next or goto > current): the CURRENT page must validate.
 *   Skipped pages are not validated — final submit validates everything.
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { useFormContext } from "react-hook-form";

import { buildFieldPageMap, type WizardPage } from "@/lib/form-wizard";

export type WizardNavigationResult =
  | { ok: true; page: number }
  | { ok: false; error: string };

export type WizardContextValue = {
  pages: WizardPage[];
  /** 1-based current page */
  currentPage: number;
  /** Navigate to a page (forward moves validate the current page) */
  goToPage: (page: number) => Promise<WizardNavigationResult>;
  next: () => Promise<WizardNavigationResult>;
  previous: () => Promise<WizardNavigationResult>;
  /** Which page a field lives on */
  pageForField: (fieldId: string) => WizardPage | undefined;
};

const WizardContext = createContext<WizardContextValue | null>(null);

type WizardProviderProps = {
  /** Resolved pages from prepareWizardPages; null renders children bare */
  pages: WizardPage[] | null;
  children: ReactNode;
};

export function WizardProvider({ pages, children }: WizardProviderProps) {
  if (!pages || pages.length === 0) {
    return children;
  }
  return <WizardProviderInner pages={pages}>{children}</WizardProviderInner>;
}

function WizardProviderInner({
  pages,
  children,
}: {
  pages: WizardPage[];
  children: ReactNode;
}) {
  const { trigger } = useFormContext();
  const [currentPage, setCurrentPage] = useState(1);

  const fieldPageMap = useMemo(() => buildFieldPageMap(pages), [pages]);

  const goToPage = useCallback(
    async (target: number): Promise<WizardNavigationResult> => {
      if (!Number.isInteger(target) || target < 1 || target > pages.length) {
        return {
          ok: false,
          error: `Page ${target} does not exist (form has ${pages.length} pages).`,
        };
      }

      if (target > currentPage) {
        const currentFields = pages[currentPage - 1].fieldIds;
        const valid = await trigger(currentFields, { shouldFocus: true });
        if (!valid) {
          return {
            ok: false,
            error: `Page ${currentPage} has validation errors; fix them before moving forward.`,
          };
        }
      }

      setCurrentPage(target);
      return { ok: true, page: target };
    },
    [currentPage, pages, trigger],
  );

  const next = useCallback(() => goToPage(currentPage + 1), [
    goToPage,
    currentPage,
  ]);
  const previous = useCallback(() => goToPage(currentPage - 1), [
    goToPage,
    currentPage,
  ]);

  const pageForField = useCallback(
    (fieldId: string) => fieldPageMap.get(fieldId),
    [fieldPageMap],
  );

  const value: WizardContextValue = {
    pages,
    currentPage,
    goToPage,
    next,
    previous,
    pageForField,
  };

  return (
    <WizardContext.Provider value={value}>{children}</WizardContext.Provider>
  );
}

/** Access the wizard. Throws outside a WizardProvider with pages. */
export function useWizard(): WizardContextValue {
  const ctx = useContext(WizardContext);
  if (!ctx) {
    throw new Error("useWizard must be used within a WizardProvider");
  }
  return ctx;
}

/** Optional variant — null on single-page forms. */
export function useOptionalWizard(): WizardContextValue | null {
  return useContext(WizardContext);
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run src/hooks/use-wizard.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/use-wizard.tsx src/hooks/use-wizard.test.tsx
git commit -m "feat(wizard): WizardProvider with validation-gated navigation"
```

---

### Task 11: SuggestionReview — expose `pendingFieldIds` `[mechanical]`

**Files:**
- Modify: `src/hooks/use-suggestion-review.tsx`

- [ ] **Step 1: Add reactive pending field ids**

In `SuggestionReviewContextValue` add after `pendingCount`:

```typescript
  /** Field IDs with pending suggestions (reactive, for per-page badges) */
  pendingFieldIds: string[];
```

In the provider, next to `const [pendingCount, setPendingCount] = useState(0);`:

```typescript
  const [pendingFieldIds, setPendingFieldIds] = useState<string[]>([]);
```

In `addPending`, after `setPendingCount(pendingRef.current.length);`:

```typescript
      setPendingFieldIds([...pendingRef.current]);
```

In `removePending`, after `setPendingCount(pendingRef.current.length);`:

```typescript
      setPendingFieldIds([...pendingRef.current]);
```

Add `pendingFieldIds,` to the `value` object.

- [ ] **Step 2: Verify**

```bash
pnpm exec tsc --noEmit
pnpm vitest run src/hooks
```
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/hooks/use-suggestion-review.tsx
git commit -m "feat(suggestions): expose pendingFieldIds for page badges"
```

---

### Task 12: ChatProvider — currentStep + wizard tool context

**Files:**
- Modify: `src/components/chat/chat-provider.tsx`
- Modify: `src/hooks/use-livekit-tools.tsx` (SCOPE ADDED by T7 review: the voice RPC path also binds `wizard: null`; wire the same wizard API there or voice navigateForm/editFields page attribution silently never works on multi-page forms)

- [ ] **Step 1: Wire the wizard into chat**

Add import:

```typescript
import { useOptionalWizard } from "@/hooks/use-wizard";
```

Inside `ChatProvider`, after `const { getValues } = useFormContext();`:

```typescript
  const wizard = useOptionalWizard();
```

Build the tool context once (before `useChat`):

```typescript
  // Wizard API handed to client tool executors (null on single-page forms)
  const wizardToolApi = useMemo(
    () =>
      wizard
        ? {
            getCurrentPage: () => wizard.currentPage,
            getPageCount: () => wizard.pages.length,
            goToPage: wizard.goToPage,
            getFieldPage: (fieldId: string) =>
              wizard.pageForField(fieldId)?.page,
          }
        : null,
    [wizard],
  );
```

In `onToolCall`, replace the `wizard: null` placeholder from Task 7:

```typescript
        const boundExecutor = executor({
          getHandler: fieldHandlers.getHandler,
          getAllFieldIds: fieldHandlers.getAllFieldIds,
          wizard: wizardToolApi,
        });
```

Note: `onToolCall` closes over `wizardToolApi`; `useChat` options capture the first render's closure in some AI SDK versions. Guard against staleness with a ref (same pattern the file's fetch workaround uses):

```typescript
  const wizardToolApiRef = useRef(wizardToolApi);
  wizardToolApiRef.current = wizardToolApi;
```

and use `wizard: wizardToolApiRef.current` inside `onToolCall`. Import `useRef` from react.

- [ ] **Step 2: Send `currentStep` in every request body**

In `sendMessageBound`, `regenerateBound`, and `resumeStreamBound`, after `body.fieldState = getFieldState();` add:

```typescript
      if (wizard) {
        body.currentStep = wizard.currentPage;
      }
```

Add `wizard` to each callback's dependency array.

- [ ] **Step 3: Verify**

```bash
pnpm exec tsc --noEmit
pnpm vitest run src/components/chat
```
Expected: PASS (the chat route already accepts `currentStep` — `src/app/api/chat/route.ts:43`).

- [ ] **Step 4: Commit**

```bash
git add src/components/chat/chat-provider.tsx
git commit -m "feat(chat): send currentStep and expose wizard API to tool executors"
```

---

### Task 13: i18n — wizard strings, 6 locales `[mechanical]`

**Files:**
- Modify: `src/messages/en.json`, `src/messages/sv.json`, `src/messages/no.json`, `src/messages/da.json`, `src/messages/fi.json`, `src/messages/is.json`

- [ ] **Step 1: Add a top-level `wizard` namespace to each locale file**

English (`en.json`):

```json
"wizard": {
  "navLabel": "Form pages",
  "pageOf": "Page {index} of {total}",
  "previous": "Previous",
  "next": "Next",
  "pageStatus": "{title}, page {index} of {total}",
  "hasErrors": "has validation errors",
  "hasSuggestions": "has pending AI suggestions",
  "pageChanged": "Now on page {index} of {total}: {title}"
}
```

Swedish (`sv.json`):

```json
"wizard": {
  "navLabel": "Formulärsidor",
  "pageOf": "Sida {index} av {total}",
  "previous": "Föregående",
  "next": "Nästa",
  "pageStatus": "{title}, sida {index} av {total}",
  "hasErrors": "har valideringsfel",
  "hasSuggestions": "har väntande AI-förslag",
  "pageChanged": "Nu på sida {index} av {total}: {title}"
}
```

Norwegian (`no.json`):

```json
"wizard": {
  "navLabel": "Skjemasider",
  "pageOf": "Side {index} av {total}",
  "previous": "Forrige",
  "next": "Neste",
  "pageStatus": "{title}, side {index} av {total}",
  "hasErrors": "har valideringsfeil",
  "hasSuggestions": "har ventende AI-forslag",
  "pageChanged": "Nå på side {index} av {total}: {title}"
}
```

Danish (`da.json`):

```json
"wizard": {
  "navLabel": "Formularsider",
  "pageOf": "Side {index} af {total}",
  "previous": "Forrige",
  "next": "Næste",
  "pageStatus": "{title}, side {index} af {total}",
  "hasErrors": "har valideringsfejl",
  "hasSuggestions": "har afventende AI-forslag",
  "pageChanged": "Nu på side {index} af {total}: {title}"
}
```

Finnish (`fi.json`):

```json
"wizard": {
  "navLabel": "Lomakkeen sivut",
  "pageOf": "Sivu {index}/{total}",
  "previous": "Edellinen",
  "next": "Seuraava",
  "pageStatus": "{title}, sivu {index}/{total}",
  "hasErrors": "sisältää validointivirheitä",
  "hasSuggestions": "sisältää odottavia tekoälyehdotuksia",
  "pageChanged": "Nyt sivulla {index}/{total}: {title}"
}
```

Icelandic (`is.json`):

```json
"wizard": {
  "navLabel": "Síður eyðublaðs",
  "pageOf": "Síða {index} af {total}",
  "previous": "Til baka",
  "next": "Áfram",
  "pageStatus": "{title}, síða {index} af {total}",
  "hasErrors": "inniheldur villur",
  "hasSuggestions": "inniheldur óafgreiddar gervigreindartillögur",
  "pageChanged": "Núna á síðu {index} af {total}: {title}"
}
```

Place the block at the same position in each file (alphabetical / matching surrounding structure — inspect `en.json`'s top-level keys and insert consistently in all six).

- [ ] **Step 2: Verify JSON validity**

```bash
for f in src/messages/*.json; do node -e "JSON.parse(require('fs').readFileSync('$f','utf8'))" && echo "$f ok"; done
```
Expected: all `ok`.

- [ ] **Step 3: Commit**

```bash
git add src/messages
git commit -m "feat(i18n): wizard navigation strings for all locales"
```

---

### Task 14: WizardNav component

**Files:**
- Create: `src/components/form/wizard-nav.tsx`

No unit test for this component (visual/wiring — covered by Task 16 runtime verification). Keep it presentational: all state comes from hooks.

- [ ] **Step 1: Implement `src/components/form/wizard-nav.tsx`**

```tsx
"use client";

/**
 * WizardNav - page indicator (breadcrumb-style) and prev/next controls
 * for multi-page forms.
 *
 * Badges:
 * - error: any RHF error on a field of that page (appears after a
 *   validation attempt — Next click or final submit)
 * - suggestion: any pending AI suggestion on a field of that page
 */

import { useTranslations } from "next-intl";
import { useFormState } from "react-hook-form";

import { useOptionalSuggestionReview } from "@/hooks/use-suggestion-review";
import { useWizard } from "@/hooks/use-wizard";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

export function WizardPageIndicator() {
  const t = useTranslations("wizard");
  const { pages, currentPage, goToPage } = useWizard();
  const { errors } = useFormState();
  const review = useOptionalSuggestionReview();
  const pendingFieldIds = review?.pendingFieldIds ?? [];

  return (
    <nav aria-label={t("navLabel")} className="mb-6">
      <ol className="flex flex-wrap items-center gap-2">
        {pages.map((page) => {
          const isCurrent = page.page === currentPage;
          const hasErrors = page.fieldIds.some((id) => id in errors);
          const hasSuggestions = page.fieldIds.some((id) =>
            pendingFieldIds.includes(id),
          );

          return (
            <li key={page.page}>
              <button
                type="button"
                onClick={() => void goToPage(page.page)}
                aria-current={isCurrent ? "step" : undefined}
                title={page.title}
                className={cn(
                  "relative flex size-9 items-center justify-center rounded-full border text-sm font-medium transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isCurrent
                    ? "border-brown-800 bg-brown-800 text-white"
                    : "border-brown-400 bg-white text-brown-800 hover:border-brown-800",
                  hasErrors && "border-digg-error bg-digg-pink-10 text-digg-error",
                )}
              >
                {page.page}
                {hasSuggestions && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 size-3 rounded-full bg-digg-brown-50"
                  />
                )}
                <span className="sr-only">
                  {t("pageStatus", {
                    title: page.title,
                    index: page.page,
                    total: pages.length,
                  })}
                  {hasErrors ? `, ${t("hasErrors")}` : ""}
                  {hasSuggestions ? `, ${t("hasSuggestions")}` : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-sm text-digg-brown-50">
        {t("pageOf", { index: currentPage, total: pages.length })}
      </p>
    </nav>
  );
}

type WizardControlsProps = {
  /** The form's submit button, rendered only on the last page */
  submitButton: React.ReactNode;
};

export function WizardControls({ submitButton }: WizardControlsProps) {
  const t = useTranslations("wizard");
  const { pages, currentPage, next, previous } = useWizard();
  const isFirst = currentPage === 1;
  const isLast = currentPage === pages.length;

  return (
    <div className="flex items-center justify-between gap-4 pt-4 md:col-span-2">
      <Button
        type="button"
        variant="outline"
        onClick={() => void previous()}
        disabled={isFirst}
      >
        {t("previous")}
      </Button>
      {isLast ? (
        submitButton
      ) : (
        <Button type="button" onClick={() => void next()}>
          {t("next")}
        </Button>
      )}
    </div>
  );
}
```

Check that `src/lib/utils.ts` exports `cn` (shadcn convention) and `Button` supports `variant="outline"` — adjust to the repo's actual `Button` API if it differs (read `src/components/ui/button.tsx` first).

- [ ] **Step 2: Verify**

```bash
pnpm exec tsc --noEmit && pnpm lint:check
```
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add src/components/form/wizard-nav.tsx
git commit -m "feat(wizard): page indicator with error and suggestion badges"
```

---

### Task 15: FormContent wizard mode + page wiring

**Files:**
- Modify: `src/components/form/form-content.tsx`
- Modify: `src/app/[locale]/form/[formId]/form/page.tsx`

- [ ] **Step 1: Add wizard rendering to `FormContent`**

Changes to `src/components/form/form-content.tsx`:

1. Props gain `pages?: WizardPage[]` (import `type WizardPage` from `@/lib/form-wizard`).
2. When `pages` is absent → render exactly the current markup (legacy path, ai-risk unaffected). **Guard the legacy `numberingMap`**: it grouped by "field carries `section`"; hcg fields now ALL carry it, but hcg no longer uses the legacy path, so no change needed — verify ai-risk still renders as before.
3. When `pages` is present → new layout. Replace the single `fieldConfigs.map(...)` grid with:

```tsx
function WizardPages({
  pages,
  fieldConfigs,
}: {
  pages: WizardPage[];
  fieldConfigs: ResolvedFieldConfig[];
}) {
  const tForms = useTranslations("forms");
  const { currentPage } = useWizard();
  const configById = useMemo(
    () => new Map(fieldConfigs.map((c) => [c.id, c])),
    [fieldConfigs],
  );

  // Move focus to the active page heading on page change (skip initial mount)
  const previousPageRef = useRef(currentPage);
  useEffect(() => {
    if (previousPageRef.current !== currentPage) {
      previousPageRef.current = currentPage;
      document
        .getElementById(`wizard-page-heading-${currentPage}`)
        ?.focus();
    }
  }, [currentPage]);

  return (
    <>
      {pages.map((page) => (
        <section
          key={page.page}
          aria-labelledby={`wizard-page-heading-${page.page}`}
          className={
            page.page === currentPage
              ? "grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-8"
              : "hidden"
          }
        >
          <h2
            id={`wizard-page-heading-${page.page}`}
            tabIndex={-1}
            className="md:col-span-2 text-xl font-medium text-brown-800 mt-4 pb-2 border-b border-brown-400 focus-visible:outline-none"
          >
            {page.numberedIndex !== null && (
              <span className="text-sm font-normal text-digg-brown-50 block mb-1">
                {tForms("numbering.categoryOf", {
                  index: page.numberedIndex,
                  total: page.numberedTotal,
                })}
              </span>
            )}
            <span className="inline-flex items-center gap-2">
              {page.title}
              {page.description && (
                <SectionInfoPopover description={page.description} />
              )}
            </span>
          </h2>
          {page.sections.map((section) => (
            <Fragment key={section.key}>
              {page.sections.length > 1 && section.key !== page.sections[0].key && (
                <h3 className="md:col-span-2 text-lg font-medium text-brown-800 mt-2">
                  {section.title}
                </h3>
              )}
              {section.fieldIds.map((fieldId, qIdx) => {
                const config = configById.get(fieldId);
                if (!config) return null;
                return (
                  <div key={fieldId} className={getGridClass(config.gridColumn)}>
                    {section.numbered && (
                      <span className="text-sm text-digg-brown-50">
                        {tForms("numbering.questionOf", {
                          index: qIdx + 1,
                          total: section.fieldIds.length,
                        })}
                      </span>
                    )}
                    <FieldRenderer config={config} />
                  </div>
                );
              })}
            </Fragment>
          ))}
        </section>
      ))}
    </>
  );
}
```

4. Extract the existing info-Popover markup (form-content.tsx lines 162–178) into a small local `SectionInfoPopover({ description })` component used by both paths (legacy section header and wizard page header). Reuse `tForms("sectionInfo.label")` for the trigger's aria-label.
5. In the main `FormContent` return, wizard mode wraps everything:

```tsx
  if (pages) {
    return (
      <form
        ref={formRef}
        onSubmit={doSubmit}
        name="fortroendemodellen"
      >
        <SubmissionProgressModal pendingOpen={isPending} />
        <WizardPageIndicator />
        {state.errors && Object.keys(state.errors).length > 0 && !state.message && !state.analysisError && (
          <div role="alert" className="mb-6 rounded-md p-4 text-sm bg-digg-pink-10 text-digg-error">
            {tCommon("errors.VALIDATION_ERROR")}
          </div>
        )}
        <WizardPages pages={pages} fieldConfigs={fieldConfigs} />
        {(state.message || state.analysisError) && (
          <div role="alert" className={`mt-6 rounded-md p-4 text-sm ${state.success ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
            {errorMessage}
          </div>
        )}
        <WizardControls
          submitButton={
            <Button type="submit" disabled={isPending}>
              {isPending ? tCommon("loading") : submitLabel}
            </Button>
          }
        />
      </form>
    );
  }
  // ...existing single-page return unchanged...
```

Imports to add: `Fragment`, `useEffect`, `useRef` from react; `useWizard` from `@/hooks/use-wizard`; `WizardControls`, `WizardPageIndicator` from `./wizard-nav`; `type WizardPage` from `@/lib/form-wizard`.

Note: the form-level VALIDATION_ERROR banner + RHF errors populate on failed final submit; error badges on the indicator light up because `useFormState().errors` is reactive.

- [ ] **Step 2: Wire the page route**

In `src/app/[locale]/form/[formId]/form/page.tsx`:

```typescript
import { WizardProvider } from "@/hooks/use-wizard";
import { prepareFieldConfigs, prepareWizardPages } from "@/lib/form-utils";
```

In `FormPage`, after `fieldConfigs`:

```typescript
  const wizardPages = await prepareWizardPages(form.id, locale);
```

Wrap the content (everything currently inside `FormContextProviders`) with the provider and pass pages to `FormContent`:

```tsx
      <FormContextProviders
        submitAction={submitAndAnalyze.bind(null, form.id, locale)}
        formId={form.id}
      >
        <WizardProvider pages={wizardPages}>
          <div className="mx-auto max-w-4xl">
            {/* header unchanged */}
            <FormContent
              fieldConfigs={fieldConfigs}
              submitLabel={submitLabel}
              pages={wizardPages ?? undefined}
            />
            <ChatDrawerMount ... unchanged ... />
          </div>
        </WizardProvider>
      </FormContextProviders>
```

(`WizardProvider` needs RHF context — `FormContextProviders` renders `FormProvider` above children, so this nesting is correct.)

- [ ] **Step 3: Verify types, lint, all unit tests**

```bash
pnpm exec tsc --noEmit && pnpm lint:check && pnpm vitest run
```
Expected: all green.

- [ ] **Step 4: Commit**

```bash
git add src/components/form/form-content.tsx "src/app/[locale]/form/[formId]/form/page.tsx"
git commit -m "feat(wizard): multi-page rendering for section-based forms"
```

---

### Task 16: Runtime verification (manual, via next-dev-loop skill)

**Files:** none (verification only)

- [ ] **Step 1: Start dev server and load the form**

Use the `next-dev-loop` skill with the running `next dev`. Load `/en/form/wizard-hcg-self-assessment/form`.

- [ ] **Step 2: Verify wizard behavior**

- Page 1 shows the 3 context fields; indicator shows 9 pages, "Page 1 of 9".
- Next on empty page 1 → blocked, required errors visible, page 1 badge red.
- Fill context, Next → page 2 shows "Principle 1 of 8" + 3 questions.
- Answer only 1 of 3 questions on page 2, Next → blocked with all-or-nothing errors.
- Previous → free navigation back; indicator button to page 1 → works.
- ai-risk-assessment AND the original hcg-self-assessment forms render exactly as before (single page).\n- Chat note: searchKnowledge returns empty results on the wizard copy (no ChromaDB collection) — expected, not a failure.

- [ ] **Step 3: Verify AI integration**

In chat:
- "Go to the next page" → navigateForm executes, page changes.
- "Go to page 5" → goto works; "go to page 99" → error relayed in chat.
- From page 3 ask "suggest an answer for the budget question" (page 2 field) → suggestion lands, response mentions it is on page 2, indicator badge (dot) appears on page 2.
- Submit with a pending suggestion → blocked by existing pendingSuggestions alert.

- [ ] **Step 4: Record results**

Report any deviation before fixing. Then run the full gate once more:

```bash
pnpm exec tsc --noEmit && pnpm lint:check && pnpm vitest run
```

- [ ] **Step 5: Final commit (fixups if any)**

```bash
git add -A && git commit -m "fix(wizard): runtime verification fixups"
```

---

## Self-review notes

- **Spec coverage:** per-page validation (T10), breadcrumb indicator + error/badge (T14), LLM page metadata in Zod/meta (T1–T5), prompt context (T6), navigateForm (T8), cross-page notification via tool output + rules (T6, T9), all-pages suggestions preserved (mounted pages, T15), previous-page notification requirement (T6 rules + T9 attribution). Validation on a prefixed copy per user instruction (T4/T5) — the original hcg form is untouched; duplicated section map removed in the copy (T4), slice(1) hack bypassed for wizard forms (T15), section tooltip moved to section defs (T4/T5). Porting the wizard structure back to the original hcg form is a deliberate follow-up, not part of this plan.
- **Type consistency:** `WizardPage`/`buildWizardPages`/`buildFieldPageMap` (T1) used in T3, T6, T10, T15. `WizardToolApi`/`ClientToolContext` (T7) used in T8, T9, T12. `NavigationResult` shape `{ok:true,page}|{ok:false,error}` consistent across T7/T8/T10.
- **Known deliberate scope cuts:** likert option-const dedup in hcg schema (nice-to-have, not wizard-blocking — skipped); e2e Playwright coverage (manual dev-loop verification instead); superRefine message stays hardcoded English (pre-existing).
- **Follow-up found during T12:** the voice agent forwards `{formId, fieldState, locale}` from the `getFullFormContext` RPC to `/api/chat` without `currentStep` (`livekit-service/src/formsurf-llm.ts` ~429–435), so voice prompts on multi-page forms fall back to "assume page 1". Fix requires adding `currentStep` to `FullFormContextResponse` in `use-livekit-tools.tsx` AND forwarding it in livekit-service — cross-service change, deferred. Voice tool execution (navigateForm/editFields) works correctly regardless; only prompt context is affected.
