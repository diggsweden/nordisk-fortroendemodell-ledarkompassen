# HCG Analysis Accordions with Per-Area Sources — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each area card in the HCG report's "Detailed Overview by Area" becomes a collapsible accordion (all collapsed by default, expand/collapse-all toggle, print-safe), and each expanded area shows which knowledge-base sources informed it.

**Architecture:** Pure presentation change plus one new util. `AreaAssessmentsSection` in `report-component.tsx` becomes a controlled shadcn/Radix `<Accordion type="multiple">`; per-area source attribution comes from PR #4's `ConsumedSource.tags` (already persisted with the report), mapped to areas via `HCG_PRINCIPLES`. The PDF is a separate server-rendered tree and gets a parallel per-area sources block.

**Tech Stack:** Next.js 16, React 19, shadcn/ui (Radix accordion), Tailwind, next-intl, @react-pdf/renderer, Vitest + @testing-library/react (happy-dom).

**Spec:** `docs/superpowers/specs/2026-08-18-analysis-accordions-design.md`

**One refinement vs the spec:** the spec named the util `getAreaReferenceEntries(sources, tag)`. This plan uses `getAreaSourceEntries(sources, areaNumber)` instead — it encapsulates the areaNumber→tag lookup (via `HCG_PRINCIPLES`) inside `citation-utils.ts` so both the DOM and PDF components share one function and neither touches tag strings. Same behavior, better boundary.

## Global Constraints

- Working directory for all commands: `formsurf/` (repo root is one level up).
- Branch `feat/analysis-accordions`, stacked on `fix/hcc-analysis-source-coverage` (PR #4). Merges after PR #4. Do not rebase onto main.
- Package manager: pnpm.
- `report-component.tsx` is shared by two registered forms (`hcg-self-assessment`, `wizard-hcg-self-assessment`) — no form-specific branching may be introduced.
- The AI Risk Assessment form (`src/forms/ai-risk-assessment/`) must not be touched.
- No inline styles in DOM components — Tailwind classes only (PDF components use react-pdf StyleSheet objects; that is their idiom).
- No `dark:` Tailwind classes.
- No barrel exports; import from source files.
- i18n: every new message key goes into all six HCG locale files: `en, sv, no, da, fi, is` under `src/forms/hcg-self-assessment/messages/`. If PR #5 (Latvian) has merged by execution time, add `lv.json` too with the `[lv]` values from the tables below.
- All new user-facing strings are Claude-authored translations — flag them for MIC review in the PR description.
- Do not modify `src/components/ui/accordion.tsx` — the References section and other consumers rely on it. Customize via className/children only.
- Tests: unit/component tests are colocated (`*.test.ts[x]` next to source). Run with `pnpm test <path>`. The global vitest setup stubs `useTranslations` to return raw keys — component tests assert on keys like `"areas.expandAll"`, not English copy.

---

### Task 1: Tag-aware per-area source utils

**Files:**
- Modify: `src/forms/hcg-self-assessment/citation-utils.ts`
- Test: `src/forms/hcg-self-assessment/citation-utils.test.ts`

**Interfaces:**
- Consumes: `getReferenceEntries(sources)` (already in this file), `ConsumedSource` from `@/lib/effect/services/analysis-types` (type-only import — the module may be server-oriented, `import type` is erased at compile time), `HCG_PRINCIPLES` from `./query-planner` (`{ tag: string; number: number; title: string }[]`, tags are `"sections.prompt-1"`…`"sections.prompt-8"`).
- Produces (Tasks 4 and 5 rely on these exact signatures):
  - `sourcesHaveTags(sources: readonly SourceDocument[]): sources is readonly ConsumedSource[]`
  - `getAreaSourceEntries(sources: readonly SourceDocument[], areaNumber: number): ReferenceEntry[] | null` — `null` means "cannot attribute" (legacy report without tags, empty sources, or unknown areaNumber) → callers render nothing; `[]` means "attributable, but nothing fed this area" → callers render the explicit empty state.

Note: `HCG_PRINCIPLES` lives in `query-planner.ts`, which imports `./messages/en.json` at module level. Importing it from `citation-utils.ts` pulls that JSON into the client bundle (~15 KB pre-gzip). Accepted trade-off — the spec requires the mapping to come from `HCG_PRINCIPLES`, not string interpolation.

- [ ] **Step 1: Write the failing tests**

Append to `src/forms/hcg-self-assessment/citation-utils.test.ts` (keep the existing `urlChunk`/`fileChunk` helpers and `getReferenceEntries` describe block; extend the import line):

```ts
import {
  getAreaSourceEntries,
  getReferenceEntries,
  sourcesHaveTags,
} from "./citation-utils";
```

```ts
const taggedUrlChunk = (
  index: number,
  tags: string[],
  url = "https://example.gov/ai-governance",
): SourceDocument & { tags: string[] } => ({
  index,
  content: `url chunk ${index}`,
  title: `Doc at ${url}`,
  mediaType: "url",
  url,
  tags,
});

describe("sourcesHaveTags", () => {
  it("narrows when every source carries a tags array", () => {
    const sources = [
      taggedUrlChunk(0, ["sections.prompt-1"]),
      taggedUrlChunk(1, []),
    ];
    expect(sourcesHaveTags(sources)).toBe(true);
  });

  it("rejects legacy sources without tags", () => {
    expect(sourcesHaveTags([urlChunk(0)])).toBe(false);
  });

  it("rejects an empty source list", () => {
    expect(sourcesHaveTags([])).toBe(false);
  });

  it("rejects a mixed list where any source lacks tags", () => {
    expect(
      sourcesHaveTags([taggedUrlChunk(0, ["sections.prompt-1"]), urlChunk(1)]),
    ).toBe(false);
  });
});

describe("getAreaSourceEntries", () => {
  it("returns entries for sources tagged with the area's principle, grouped per document", () => {
    const sources = [
      taggedUrlChunk(0, ["sections.prompt-1"], "https://example.gov/a"),
      taggedUrlChunk(1, ["sections.prompt-2"], "https://example.gov/b"),
      taggedUrlChunk(2, ["sections.prompt-1", "background"], "https://example.gov/a"),
    ];

    const entries = getAreaSourceEntries(sources, 1);

    expect(entries).not.toBeNull();
    expect(entries).toHaveLength(1);
    expect(entries?.[0]?.docKey).toBe("https://example.gov/a");
    expect(entries?.[0]?.chunkCount).toBe(2);
  });

  it("returns an empty array when the area has no tagged sources (explicit thin-coverage state)", () => {
    const sources = [taggedUrlChunk(0, ["sections.prompt-2"])];
    expect(getAreaSourceEntries(sources, 1)).toEqual([]);
  });

  it("returns null for legacy sources without tags", () => {
    expect(getAreaSourceEntries([urlChunk(0)], 1)).toBeNull();
  });

  it("returns null for an area number with no matching principle", () => {
    const sources = [taggedUrlChunk(0, ["sections.prompt-1"])];
    expect(getAreaSourceEntries(sources, 99)).toBeNull();
  });

  it("returns null for an empty source list", () => {
    expect(getAreaSourceEntries([], 1)).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test src/forms/hcg-self-assessment/citation-utils.test.ts`
Expected: FAIL — `sourcesHaveTags` and `getAreaSourceEntries` are not exported.

- [ ] **Step 3: Implement the utils**

In `src/forms/hcg-self-assessment/citation-utils.ts`, add imports and the two functions:

```ts
import type { ConsumedSource } from "@/lib/effect/services/analysis-types";
import { HCG_PRINCIPLES } from "./query-planner";
```

```ts
/**
 * Narrows stored sources to PR #4's tagged shape. Reports stored before
 * tagged retrieval shipped have plain SourceDocuments — callers must
 * degrade gracefully (omit per-area attribution) when this returns false.
 */
export function sourcesHaveTags(
  sources: readonly SourceDocument[],
): sources is readonly ConsumedSource[] {
  return (
    sources.length > 0 &&
    sources.every((source) =>
      Array.isArray((source as { tags?: unknown }).tags),
    )
  );
}

/**
 * Reference entries for the sources that fed one area's brief.
 *
 * `null` = attribution impossible (legacy report, no sources, or unknown
 * area) — render nothing. `[]` = attributable but nothing fed this area —
 * render the explicit empty state; thin coverage must stay visible.
 */
export function getAreaSourceEntries(
  sources: readonly SourceDocument[],
  areaNumber: number,
): ReferenceEntry[] | null {
  const tag = HCG_PRINCIPLES.find((p) => p.number === areaNumber)?.tag;
  if (!tag || !sourcesHaveTags(sources)) return null;
  return getReferenceEntries(
    sources.filter((source) => source.tags.includes(tag)),
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test src/forms/hcg-self-assessment/citation-utils.test.ts`
Expected: PASS (existing `getReferenceEntries` tests still green).

- [ ] **Step 5: Commit**

```bash
git add src/forms/hcg-self-assessment/citation-utils.ts src/forms/hcg-self-assessment/citation-utils.test.ts
git commit -m "feat(hcg): per-area source attribution from tagged retrieval"
```

---

### Task 2: Accordion structure for area cards

**Files:**
- Modify: `src/forms/hcg-self-assessment/report-component.tsx` (`AreaAssessmentCard` ~L264-340, `AreaAssessmentsSection` ~L342-353, lucide import L11)
- Test: `src/forms/hcg-self-assessment/report-component.test.tsx` (new)

**Interfaces:**
- Consumes: `Accordion, AccordionContent, AccordionItem, AccordionTrigger` from `@/components/ui/accordion` (already imported in this file for References). `AccordionTrigger` renders a Radix `Header` (an `<h3>`) wrapping a `<button>`, appends a `ChevronDownIcon` as a direct `<svg>` child, and merges the passed className.
- Produces: `AreaAssessmentCard` renders an `AccordionItem` (must be a direct child of the section's `Accordion`); item `value` is `String(area.areaNumber)`. Task 3 converts the section's accordion to controlled mode; Task 4 adds a `sources` prop to both components.

Design details locked by the spec: whole header row is the trigger; `+`/`−` icon replaces the chevron (hide the built-in chevron with `[&>svg]:hidden` — it is a direct child; the replacement icons live inside a `<span>` so they are not direct children and survive); the progress bar sits between trigger and collapsible content so it stays visible when collapsed and keeps its `progressbar` role outside the button; the card's `<h4>` is removed (the Radix header provides `<h3>`, fixing the h2→h4 skip).

- [ ] **Step 1: Write the failing test**

Create `src/forms/hcg-self-assessment/report-component.test.tsx`:

```tsx
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";

import { HCGSelfAssessmentReport } from "./report-component";
import type { AreaAssessment, HCGAnalysisReport } from "./report-schema";

const makeArea = (n: number): AreaAssessment => ({
  areaName: `Area ${n}`,
  areaNumber: n,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 45,
  summary: `Summary for area ${n}`,
  keyObservations: [`Observation ${n}.1`],
  recommendations: [
    { title: `Rec ${n}.1`, description: "Do the thing", priority: "high" },
  ],
});

const report: HCGAnalysisReport = {
  assessmentSummary: {
    overallLevel: "partial",
    overallScore: 45,
    overallRecommendation: "Keep going.",
    keyStrengths: ["A strength"],
    keyGaps: ["A gap"],
  },
  areaAssessments: [makeArea(1), makeArea(2)],
  implementationRecommendations: [],
  metadata: {
    organizationName: "Org",
    projectName: "Project",
    analysisVersion: "1.0",
  },
};

const taggedSource = (
  index: number,
  tags: string[],
  url = `https://example.gov/doc-${index}`,
): SourceDocument & { tags: string[] } => ({
  index,
  content: `chunk ${index}`,
  title: `Doc ${index}`,
  mediaType: "url",
  url,
  tags,
});

const renderReport = (sources: SourceDocument[] = []) =>
  render(
    <HCGSelfAssessmentReport
      report={report}
      sources={sources}
      locale="en"
      createdAt="2026-08-18T00:00:00.000Z"
    />,
  );

// The vitest setup stubs useTranslations to return raw keys, so labels
// assert on keys ("areas.expandAll"), not English copy.
const areaTrigger = (name: number) =>
  screen.getByRole("button", { name: new RegExp(`Area ${name}`) });

describe("area accordions", () => {
  it("renders every area collapsed by default", () => {
    renderReport();

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "false");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Summary for area 1")).not.toBeInTheDocument();
  });

  it("expands a single area on trigger click", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(areaTrigger(1));

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Summary for area 1")).toBeInTheDocument();
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the score and progress bar visible while collapsed", () => {
    renderReport();

    const item = areaTrigger(1).closest("[data-slot='accordion-item']");
    expect(item).not.toBeNull();
    expect(within(item as HTMLElement).getAllByText("45%")).not.toHaveLength(0);
    expect(
      within(item as HTMLElement).getByRole("progressbar"),
    ).toBeInTheDocument();
  });

  it("renders area names as h3 headings under the h2 section title", () => {
    renderReport();

    expect(
      screen.getByRole("heading", { level: 3, name: /Area 1/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 4, name: /Area 1/ }),
    ).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm test src/forms/hcg-self-assessment/report-component.test.tsx`
Expected: FAIL — area cards are plain divs today: no `button` role contains "Area 1", summary text is always visible.

Contingency (environment, not logic): if Radix's accordion throws in happy-dom about a missing `ResizeObserver`, add this stub to `vitest.setup.ts` after the existing mocks, then re-run:

```ts
// Radix Accordion measures content height via ResizeObserver on expand.
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}
```

- [ ] **Step 3: Convert the area cards to accordion items**

In `src/forms/hcg-self-assessment/report-component.tsx`:

Extend the lucide import (line 11):

```tsx
import { ExternalLink, FileText, Minus, Plus } from "lucide-react";
```

Replace `AreaAssessmentCard` (the whole function, ~L264-340) with:

```tsx
function AreaAssessmentCard({ area }: { area: AreaAssessment }) {
  const t = useTranslations("report");

  return (
    <AccordionItem
      value={String(area.areaNumber)}
      className="bg-digg-white border border-digg-black-10 p-6 mb-4"
    >
      <AccordionTrigger className="group items-start py-0 text-base hover:no-underline [&>svg]:hidden">
        <div className="flex flex-1 items-start justify-between gap-4">
          <div>
            <span className="font-medium text-digg-black-100 text-lg">
              {area.areaName}
            </span>
            <div className="flex items-center gap-3 mt-2">
              <Badge
                variant="outline"
                className={`text-xs ${practiceLevelColors[area.practiceLevel]}`}
              >
                {t(`practiceLevelLabels.${area.practiceLevel}`)}
              </Badge>
              <Badge
                variant="outline"
                className={`text-xs ${riskColors[area.riskLevel]}`}
              >
                {t(`riskLabels.${area.riskLevel}`)}
              </Badge>
            </div>
          </div>
          <div className="text-right">
            <div className={`text-3xl font-bold ${scoreColor(area.score)}`}>
              {area.score}%
            </div>
            <div className="text-xs text-digg-brown-50">{t("areas.score")}</div>
          </div>
        </div>
        <span aria-hidden="true" className="mt-1 shrink-0 text-digg-black-100">
          <Plus className="size-5 group-data-[state=open]:hidden" />
          <Minus className="size-5 hidden group-data-[state=open]:block" />
        </span>
      </AccordionTrigger>

      <Progress
        value={area.score}
        className={`h-2 my-4 ${progressColor(area.score)}`}
      />

      <AccordionContent className="pb-0 text-base">
        <Paragraph>{area.summary}</Paragraph>

        {area.keyObservations.length > 0 && (
          <>
            <div className="text-sm font-medium text-digg-brown-100 mb-2">
              {t("areas.keyObservations")}
            </div>
            <BulletList items={area.keyObservations} />
          </>
        )}

        {area.recommendations.length > 0 && (
          <>
            <div className="text-sm font-medium text-digg-brown-100 mb-2">
              {t("areas.topRecommendations")}
            </div>
            <div className="space-y-2">
              {area.recommendations.map((rec) => (
                <div
                  key={rec.title}
                  className={`border border-digg-black-10 border-l-4 p-3 ${priorityColors[rec.priority]}`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium text-sm text-digg-black-100">
                      {rec.title}
                    </span>
                    <Badge variant="outline" className="text-xs">
                      {t(`priorityLabels.${rec.priority}`)}
                    </Badge>
                  </div>
                  <p className="text-sm text-digg-brown-100">
                    {rec.description}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </AccordionContent>
    </AccordionItem>
  );
}
```

(The observations/recommendations markup is byte-identical to today's — only the wrapper changed from `div` to `AccordionItem`/`AccordionContent`, the `<h4>` became a `<span>` inside the trigger, and `Progress` moved between trigger and content with `my-4`.)

Replace `AreaAssessmentsSection` (~L342-353) with:

```tsx
function AreaAssessmentsSection({ areas }: { areas: AreaAssessment[] }) {
  const t = useTranslations("report");

  return (
    <section className="mb-10">
      <SectionTitle>{t("sections.detailedOverview")}</SectionTitle>
      <Accordion type="multiple">
        {areas.map((area) => (
          <AreaAssessmentCard key={area.areaNumber} area={area} />
        ))}
      </Accordion>
    </section>
  );
}
```

(Uncontrolled with no `defaultValue` = all collapsed. Task 3 makes it controlled.)

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm test src/forms/hcg-self-assessment/report-component.test.tsx`
Expected: PASS, all 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/forms/hcg-self-assessment/report-component.tsx src/forms/hcg-self-assessment/report-component.test.tsx
git commit -m "feat(hcg): render report areas as accordions, collapsed by default"
```

(Include `vitest.setup.ts` in the add if the ResizeObserver contingency was needed.)

---

### Task 3: Expand/collapse-all toggle + print expansion

**Files:**
- Modify: `src/forms/hcg-self-assessment/report-component.tsx` (`AreaAssessmentsSection` from Task 2)
- Modify: `src/forms/hcg-self-assessment/messages/en.json`, `sv.json`, `no.json`, `da.json`, `fi.json`, `is.json` (`report.areas`)
- Test: `src/forms/hcg-self-assessment/report-component.test.tsx`

**Interfaces:**
- Consumes: `AreaAssessmentCard` items valued `String(area.areaNumber)` (Task 2).
- Produces: message keys `report.areas.expandAll` / `report.areas.collapseAll` (Task 4/5 do not depend on these, but the PR description's translation-review note covers them).

Behavior locked by the spec: single adaptive button — "Expand all" while at least one area is closed, "Collapse all" only when all are open. `beforeprint` expands everything (via `flushSync`, so the DOM is updated before the browser captures the print layout); `afterprint` restores the pre-print state.

- [ ] **Step 1: Write the failing tests**

Append to the `describe("area accordions", ...)` block in `report-component.test.tsx`:

```tsx
import { act } from "@testing-library/react";
```

(add `act` to the existing @testing-library/react import)

```tsx
  it("expand-all opens every area, flips to collapse-all, and collapses back", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(screen.getByRole("button", { name: "areas.expandAll" }));

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.queryByRole("button", { name: "areas.expandAll" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "areas.collapseAll" }));

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "false");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
  });

  it("shows expand-all while any area is closed", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(areaTrigger(1));

    expect(
      screen.getByRole("button", { name: "areas.expandAll" }),
    ).toBeInTheDocument();
  });

  it("expands everything for print and restores the prior state after", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(areaTrigger(1));

    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "true");

    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm test src/forms/hcg-self-assessment/report-component.test.tsx`
Expected: FAIL — no button named "areas.expandAll" exists.

- [ ] **Step 3: Implement controlled state, toggle, and print handlers**

In `report-component.tsx`, add imports:

```tsx
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
```

Replace `AreaAssessmentsSection` with:

```tsx
function AreaAssessmentsSection({ areas }: { areas: AreaAssessment[] }) {
  const t = useTranslations("report");
  const [openAreas, setOpenAreas] = useState<string[]>([]);
  const preprintOpenAreas = useRef<string[] | null>(null);
  const allValues = areas.map((area) => String(area.areaNumber));
  const allOpen = areas.length > 0 && openAreas.length === allValues.length;

  useEffect(() => {
    // flushSync: the browser captures print layout right after beforeprint,
    // so the expansion must hit the DOM synchronously.
    const expandForPrint = () => {
      flushSync(() => {
        setOpenAreas((current) => {
          preprintOpenAreas.current = current;
          return areas.map((area) => String(area.areaNumber));
        });
      });
    };
    const restoreAfterPrint = () => {
      setOpenAreas((current) => {
        const saved = preprintOpenAreas.current;
        preprintOpenAreas.current = null;
        return saved ?? current;
      });
    };
    window.addEventListener("beforeprint", expandForPrint);
    window.addEventListener("afterprint", restoreAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", expandForPrint);
      window.removeEventListener("afterprint", restoreAfterPrint);
    };
  }, [areas]);

  return (
    <section className="mb-10">
      <div className="flex items-baseline justify-between gap-4">
        <SectionTitle>{t("sections.detailedOverview")}</SectionTitle>
        <button
          type="button"
          onClick={() => setOpenAreas(allOpen ? [] : allValues)}
          className="text-sm font-medium text-digg-black-100 underline-offset-4 hover:underline whitespace-nowrap"
        >
          {allOpen ? t("areas.collapseAll") : t("areas.expandAll")}
        </button>
      </div>
      <Accordion type="multiple" value={openAreas} onValueChange={setOpenAreas}>
        {areas.map((area) => (
          <AreaAssessmentCard key={area.areaNumber} area={area} />
        ))}
      </Accordion>
    </section>
  );
}
```

- [ ] **Step 4: Add the toggle labels to all six locale files**

In each file under `src/forms/hcg-self-assessment/messages/`, extend the `report.areas` object (currently `score`, `keyObservations`, `topRecommendations`) with two keys:

| file | `expandAll` | `collapseAll` |
| --- | --- | --- |
| en.json | `Expand all` | `Collapse all` |
| sv.json | `Expandera alla` | `Fäll ihop alla` |
| no.json | `Utvid alle` | `Fold sammen alle` |
| da.json | `Udvid alle` | `Fold alle sammen` |
| fi.json | `Laajenna kaikki` | `Supista kaikki` |
| is.json | `Opna allt` | `Loka öllu` |

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm test src/forms/hcg-self-assessment/report-component.test.tsx`
Expected: PASS, all 7 tests.

- [ ] **Step 6: Commit**

```bash
git add src/forms/hcg-self-assessment/report-component.tsx src/forms/hcg-self-assessment/report-component.test.tsx src/forms/hcg-self-assessment/messages/
git commit -m "feat(hcg): expand/collapse-all toggle and print-safe accordion expansion"
```

---

### Task 4: Per-area sources block in the DOM report

**Files:**
- Modify: `src/forms/hcg-self-assessment/report-component.tsx`
- Modify: all six `src/forms/hcg-self-assessment/messages/*.json` (`report.areas`)
- Test: `src/forms/hcg-self-assessment/report-component.test.tsx`

**Interfaces:**
- Consumes: `getAreaSourceEntries(sources, areaNumber): ReferenceEntry[] | null` and its null/empty contract (Task 1); `AccordionContent` body from Task 2.
- Produces: `AreaAssessmentCard` and `AreaAssessmentsSection` gain a `sources: SourceDocument[]` prop, passed down from `HCGSelfAssessmentReport`; message keys `report.areas.sourcesTitle`, `report.areas.sourcesEmpty`.

- [ ] **Step 1: Write the failing tests**

Append to `report-component.test.tsx`:

```tsx
describe("per-area sources", () => {
  it("lists the documents that fed the area, grouped per document", async () => {
    const user = userEvent.setup();
    renderReport([
      taggedSource(0, ["sections.prompt-1"], "https://example.gov/a"),
      taggedSource(1, ["sections.prompt-1"], "https://example.gov/a"),
      taggedSource(2, ["sections.prompt-2"], "https://example.gov/b"),
    ]);

    await user.click(areaTrigger(1));

    const body = screen.getByText("Summary for area 1").closest(
      "[data-slot='accordion-content']",
    ) as HTMLElement;
    expect(within(body).getByText("areas.sourcesTitle")).toBeInTheDocument();
    // Doc 0 and Doc 1 share a URL → one grouped entry, titled by first chunk.
    expect(within(body).getByRole("link", { name: /Doc 0/ })).toHaveAttribute(
      "href",
      "https://example.gov/a",
    );
    expect(within(body).queryByText(/Doc 2/)).not.toBeInTheDocument();
  });

  it("states explicitly when no sources fed the area", async () => {
    const user = userEvent.setup();
    renderReport([taggedSource(0, ["sections.prompt-2"])]);

    await user.click(areaTrigger(1));

    expect(screen.getByText("areas.sourcesEmpty")).toBeInTheDocument();
  });

  it("omits the block entirely for legacy reports without tags", async () => {
    const user = userEvent.setup();
    renderReport([
      {
        index: 0,
        content: "legacy chunk",
        title: "Legacy Doc",
        mediaType: "url",
        url: "https://example.gov/legacy",
      },
    ]);

    await user.click(areaTrigger(1));

    expect(screen.queryByText("areas.sourcesTitle")).not.toBeInTheDocument();
    expect(screen.queryByText("areas.sourcesEmpty")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm test src/forms/hcg-self-assessment/report-component.test.tsx`
Expected: FAIL — "areas.sourcesTitle" never renders.

- [ ] **Step 3: Implement the AreaSources block**

In `report-component.tsx`:

Extend the citation-utils import:

```tsx
import { getAreaSourceEntries, getReferenceEntries } from "./citation-utils";
```

Add the component (place it directly above `AreaAssessmentCard`):

```tsx
function AreaSources({
  sources,
  areaNumber,
}: {
  sources: SourceDocument[];
  areaNumber: number;
}) {
  const t = useTranslations("report");
  const entries = getAreaSourceEntries(sources, areaNumber);

  // null = attribution impossible (legacy report without tags): omit.
  if (entries === null) return null;

  return (
    <div className="mt-4 border-t border-digg-black-10 pt-3">
      <div className="text-sm font-medium text-digg-brown-100 mb-2">
        {t("areas.sourcesTitle")}
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-digg-brown-50 italic">
          {t("areas.sourcesEmpty")}
        </p>
      ) : (
        <ul className="space-y-1">
          {entries.map((entry) => (
            <li key={entry.docKey} className="text-sm text-digg-brown-100">
              {entry.link ? (
                <a
                  href={entry.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-digg-green hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  {entry.title}
                </a>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <FileText className="w-3 h-3" />
                  {entry.title}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

Thread `sources` through:

- `AreaAssessmentCard` signature becomes
  `function AreaAssessmentCard({ area, sources }: { area: AreaAssessment; sources: SourceDocument[] })`
  and `<AreaSources sources={sources} areaNumber={area.areaNumber} />` goes at the end of its `AccordionContent`, after the recommendations block.
- `AreaAssessmentsSection` signature becomes
  `function AreaAssessmentsSection({ areas, sources }: { areas: AreaAssessment[]; sources: SourceDocument[] })`
  and it renders `<AreaAssessmentCard key={area.areaNumber} area={area} sources={sources} />`.
- In `HCGSelfAssessmentReport`, the call becomes
  `<AreaAssessmentsSection areas={report.areaAssessments} sources={sources} />`.

- [ ] **Step 4: Add the source labels to all six locale files**

Extend `report.areas` in each messages file:

| file | `sourcesTitle` | `sourcesEmpty` |
| --- | --- | --- |
| en.json | `Sources for this area` | `No knowledge-base sources informed this assessment.` |
| sv.json | `Källor för detta område` | `Inga källor från kunskapsbasen låg till grund för denna bedömning.` |
| no.json | `Kilder for dette området` | `Ingen kilder fra kunnskapsbasen lå til grunn for denne vurderingen.` |
| da.json | `Kilder til dette område` | `Ingen kilder fra vidensbasen lå til grund for denne vurdering.` |
| fi.json | `Tämän osa-alueen lähteet` | `Arvion pohjana ei käytetty tietopohjan lähteitä.` |
| is.json | `Heimildir fyrir þetta svið` | `Engar heimildir úr þekkingargrunninum lágu til grundvallar þessu mati.` |

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm test src/forms/hcg-self-assessment/report-component.test.tsx`
Expected: PASS, all 10 tests.

- [ ] **Step 6: Commit**

```bash
git add src/forms/hcg-self-assessment/report-component.tsx src/forms/hcg-self-assessment/report-component.test.tsx src/forms/hcg-self-assessment/messages/
git commit -m "feat(hcg): show per-area knowledge sources inside each accordion"
```

---

### Task 5: Per-area sources in the PDF

**Files:**
- Modify: `src/forms/hcg-self-assessment/report-pdf.tsx` (`AreaAssessmentCard` ~L360-421, area map in `AnalysisReportPDF` ~L530-532, citation-utils import L11)
- Test: `src/forms/hcg-self-assessment/report-pdf.test.tsx` (new)

**Interfaces:**
- Consumes: `getAreaSourceEntries(sources, areaNumber)` and `ReferenceEntry` (Task 1); message keys `report.areas.sourcesTitle` / `sourcesEmpty` (Task 4 — the PDF route's translator reads the same files); existing `styles.subsectionTitle`, `styles.recDesc`.
- Produces: nothing consumed later.

- [ ] **Step 1: Write the failing test**

Create `src/forms/hcg-self-assessment/report-pdf.test.tsx` (pattern follows `src/forms/ai-risk-assessment/report-pdf.test.tsx`: render through `renderToBuffer`, assert no crash):

```tsx
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";

import { AnalysisReportPDF } from "./report-pdf";
import type { AreaAssessment, HCGAnalysisReport } from "./report-schema";

const makeArea = (n: number): AreaAssessment => ({
  areaName: `Area ${n}`,
  areaNumber: n,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 45,
  summary: `Summary for area ${n}`,
  keyObservations: [`Observation ${n}.1`],
  recommendations: [
    { title: `Rec ${n}.1`, description: "Do the thing", priority: "high" },
  ],
});

const report: HCGAnalysisReport = {
  assessmentSummary: {
    overallLevel: "partial",
    overallScore: 45,
    overallRecommendation: "Keep going.",
    keyStrengths: ["A strength"],
    keyGaps: ["A gap"],
  },
  areaAssessments: [makeArea(1), makeArea(2)],
  implementationRecommendations: [],
  metadata: {
    organizationName: "Org",
    projectName: "Project",
    analysisVersion: "1.0",
  },
};

const t = (key: string) => key;

describe("HCG report PDF", () => {
  it("renders with tagged sources (per-area attribution active)", async () => {
    const sources: SourceDocument[] = [
      {
        index: 0,
        content: "chunk 0",
        title: "Doc 0",
        mediaType: "url",
        url: "https://example.gov/a",
        tags: ["sections.prompt-1"],
      } as SourceDocument,
    ];

    const buffer = await renderToBuffer(
      <AnalysisReportPDF
        report={report}
        sources={sources}
        createdAt="2026-08-18T00:00:00.000Z"
        t={t}
      />,
    );

    expect(buffer.length).toBeGreaterThan(0);
  });

  it("renders legacy reports whose sources have no tags", async () => {
    const sources: SourceDocument[] = [
      {
        index: 0,
        content: "legacy chunk",
        title: "Legacy Doc",
        mediaType: "file",
        filename: "legacy.pdf",
      },
    ];

    const buffer = await renderToBuffer(
      <AnalysisReportPDF
        report={report}
        sources={sources}
        createdAt="2026-08-18T00:00:00.000Z"
        t={t}
      />,
    );

    expect(buffer.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run the test to verify current behavior**

Run: `pnpm test src/forms/hcg-self-assessment/report-pdf.test.tsx`
Expected: PASS (this is a characterization baseline — the PDF renders today; the point is that it still renders after Step 3, exercising both the tagged and legacy paths through the new block).

- [ ] **Step 3: Add the per-area sources block to the PDF**

In `src/forms/hcg-self-assessment/report-pdf.tsx`:

Extend the citation-utils import (line 11):

```tsx
import { getAreaSourceEntries, getReferenceEntries } from "./citation-utils";
```

In `AreaAssessmentCard`, extend the props and append the block after the recommendations `View`:

```tsx
function AreaAssessmentCard({
  area,
  sources,
  t,
}: {
  area: AreaAssessment;
  sources: SourceDocument[];
  t: Props["t"];
}) {
  const sourceEntries = getAreaSourceEntries(sources, area.areaNumber);
  // ...existing render unchanged, then before the closing </View>:
```

```tsx
      {sourceEntries !== null && (
        <View style={{ marginTop: 6 }}>
          <Text style={[styles.subsectionTitle, { fontSize: 9 }]}>
            {t("areas.sourcesTitle")}
          </Text>
          {sourceEntries.length === 0 ? (
            <Text style={styles.recDesc}>{t("areas.sourcesEmpty")}</Text>
          ) : (
            sourceEntries.map((entry) => (
              <Text key={entry.docKey} style={styles.recDesc}>
                • {entry.title}
                {entry.link ? ` — ${entry.link}` : ""}
              </Text>
            ))
          )}
        </View>
      )}
```

In `AnalysisReportPDF` (~L530-532), pass sources through:

```tsx
        {report.areaAssessments.map((area) => (
          <AreaAssessmentCard
            key={area.areaNumber}
            area={area}
            sources={sources}
            t={t}
          />
        ))}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm test src/forms/hcg-self-assessment/report-pdf.test.tsx`
Expected: PASS, both tests.

- [ ] **Step 5: Commit**

```bash
git add src/forms/hcg-self-assessment/report-pdf.tsx src/forms/hcg-self-assessment/report-pdf.test.tsx
git commit -m "feat(hcg): per-area sources in the PDF report"
```

---

### Task 6: Full verification + PR

**Files:** none new.

- [ ] **Step 1: Full unit-test suite**

Run: `pnpm test`
Expected: PASS, no regressions outside the HCG form.

- [ ] **Step 2: Lint and typecheck**

Run: `pnpm lint:check && pnpm typecheck`
Expected: clean. If biome wants formatting fixes, run `pnpm lint` and re-stage.

- [ ] **Step 3: Manual smoke in the dev loop (visual + a11y spot-check)**

Use the `next-dev-loop` skill (pairs with the `next-devtools` MCP) to start the app, generate or open an HCG analysis result page, and verify: all areas collapsed on load with title/badges/score/progress visible; `+`/`−` icon flips; expand-all/collapse-all label flips; keyboard toggling with Enter/Space on a focused trigger; per-area sources block (or its empty state) inside an expanded area; browser print preview (Cmd+P) shows all area bodies. Take a screenshot for the PR.

- [ ] **Step 4: Push and open the PR**

```bash
git push -u origin feat/analysis-accordions
gh pr create --base fix/hcc-analysis-source-coverage \
  --title "feat(hcg): collapsible area accordions with per-area sources" \
  --body "$(cat <<'EOF'
## Summary
- Areas in "Detailed Overview by Area" render as accordions (all collapsed by default), with an expand/collapse-all toggle
- Radix headers render the area names as h3, fixing the h2→h4 heading skip; aria-expanded and keyboard support come from Radix
- beforeprint/afterprint expands everything for browser print; the PDF is a separate render tree and unaffected by accordion state
- Each expanded area lists the knowledge-base documents that fed its brief (PR #4's tagged retrieval), with an explicit empty state when coverage is thin; legacy reports without tags render without the block
- Same block mirrored in the PDF area cards

## Notes for review
- Stacked on #4 (`fix/hcc-analysis-source-coverage`) — merge that first; this PR's base is set accordingly
- New i18n keys (`report.areas.expandAll/collapseAll/sourcesTitle/sourcesEmpty`) in all six locales are Claude-authored — needs MIC review of the translations
- If #5 (Latvian) merges first, `lv.json` needs the same four keys

Spec: docs/superpowers/specs/2026-08-18-analysis-accordions-design.md

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

Expected: PR opens against `fix/hcc-analysis-source-coverage`.
