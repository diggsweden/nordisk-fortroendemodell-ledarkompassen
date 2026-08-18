# Analysis accordions with per-area sources (HCG report)

**Date:** 2026-08-18
**Branch:** `feat/analysis-accordions`, stacked on `fix/hcc-analysis-source-coverage` (PR #4). Merges after PR #4.
**Ticket:** Analysdelen — Kolapsa/utvidga (accordion collapse/expand for the analysis report), extended to include per-area source citations per the ticket's developer notes.

## Goal

The HCG self-assessment analysis report is long. Each area card in "Detailed Overview by Area" becomes an accordion so users get an overview of all areas and can focus on one at a time. Each expanded area also shows which knowledge-base sources informed its assessment, so a thin source base is visible rather than hidden by the layout.

## Scope

- **In:** the per-area cards inside "Detailed Overview by Area" in the HCG report (`formsurf/src/forms/hcg-self-assessment/report-component.tsx`). Both registered HCG forms (`hcg-self-assessment` and `wizard-hcg-self-assessment`) share this component and get the change automatically.
- **Out:** the AI Risk Assessment report; the report's other sections (Summary, Implementation, Further Reading stay as they are); the pre-existing double-`<h1>` on the results page; the AI-risk report's disconnected citation mechanisms.

## Decisions made during brainstorming

1. **Per-area cards only** become accordions — not the top-level report sections. Matches the design mock (each area row shows a `+` toggle).
2. **All areas collapsed by default.** The collapsed header row already carries the key signal: name, practice badge, risk badge, score, progress bar.
3. **Per-area sources are included in this ticket**, built on PR #4's tag-based retrieval attribution — not on model-emitted citations. The HCG prompt design deliberately forbids citation-style output (HCG-001/002/008), and PR #4 already records which principle brief each retrieved chunk was packed into (`ConsumedSource.tags`). Attribution therefore reflects what generation was actually fed, with no trust in model self-reporting.
4. **Stacked on PR #4.** This branch is based on `fix/hcc-analysis-source-coverage` and must merge after it.

## Design

### 1. Accordion structure

`AreaAssessmentsSection` renders a controlled `<Accordion type="multiple">` (the existing shadcn/Radix component, already used by this file's References section). One `AccordionItem` per entry in `report.areaAssessments`, keyed and valued by `areaNumber`. The section maps the array with no assumptions about length, so schema changes to the number of areas need no UI change.

Per item:

- **Trigger row** (whole row clickable, always visible): area name, practice-level badge, risk-level badge, colored score percentage, and a `+` icon that becomes `−` when open (replacing the shadcn default chevron, per the design mock). The Radix accordion header renders as `<h3>`, which fixes the current heading skip (h2 section title → h4 area name); the card's `<h4>` is removed.
- **Below the trigger, always visible:** the score progress bar. It stays outside the trigger button so its `progressbar` role is not flattened by button semantics, and so the collapsed row matches the mock.
- **Collapsible body:** the existing summary paragraph, key observations, and recommendations markup, unchanged, plus the new per-area sources block (section 3).

Keyboard navigation, `aria-expanded`, and focus handling come from Radix. Tests cover our wiring, not library internals.

### 2. Expand all / collapse all

A single adaptive text button in the section header row, right of the "Detailed Overview by Area" title:

- Label **"Expand all"** while at least one area is closed → opens all.
- Label **"Collapse all"** when all areas are open → closes all.

Open state is a `useState<string[]>` in `AreaAssessmentsSection` (controlled accordion). No persistence, no URL state.

### 3. Per-area sources

- New util in `formsurf/src/forms/hcg-self-assessment/citation-utils.ts`: `getAreaReferenceEntries(sources, tag)` — filters sources whose `tags` include the area's tag, then groups chunks into one entry per document (same grouping rule as `getReferenceEntries`, so an area never lists the same document twice).
- Area ↔ tag mapping comes from `HCG_PRINCIPLES` in `query-planner.ts` (`areaNumber` ↔ `sections.prompt-N`), not from string interpolation in the component.
- Each accordion body ends with a **"Sources for this area"** block: document titles, linked when URL-typed.
- **Explicit empty state:** when no source fed the area's brief, the block states that no knowledge-base sources informed the assessment. Thin coverage must be visible, never silently omitted.
- **Legacy reports:** stored analyses predating PR #4 have sources without `tags`. A runtime type guard in `citation-utils.ts` narrows `SourceDocument` to the tagged shape; when no source carries tags, the per-area block is omitted entirely and the report renders as today. No changes to shared types in `lib/effect/services/`.
- The global "Further Reading" section is unchanged.

### 4. Print and PDF export

- **PDF download** renders a separate server-side tree (`report-pdf.tsx` via `@react-pdf/renderer`), so DOM accordion state cannot affect it. For parity, the PDF area cards also gain the per-area sources block (with the same legacy fallback).
- **Browser print (Cmd+P):** a `beforeprint` listener expands all areas; `afterprint` restores the prior open state. This keeps the "print shows everything" criterion without fighting Radix's mount/hide behavior with print CSS.

### 5. i18n

New keys in the HCG form messages under `report.areas`, in all six locales (`en, sv, no, da, fi, is`):

- `expandAll`, `collapseAll` — the toggle labels
- `sourcesTitle` — "Sources for this area"
- `sourcesEmpty` — the explicit no-sources statement

Coordination note: if the Latvian locale PR (#5) merges before this branch, `lv.json` needs the same keys.

### 6. Testing

- **Unit (`citation-utils`):** tag filtering, per-document grouping, empty result, legacy shape without `tags`.
- **Component (`@testing-library/react`):** default state all collapsed; expand-all opens every area and label flips to collapse-all; `aria-expanded` reflects state; per-area sources render with tagged sources; explicit empty state renders for an area with no tagged sources; legacy reports (no tags anywhere) render without the sources block.
- **PDF:** extend the existing `report-pdf` test to cover the per-area sources block.

## Acceptance criteria mapping

| Ticket criterion | How it is met |
| --- | --- |
| Sections render as accordions | One accordion item per `areaAssessments` entry |
| Defined default state | All collapsed (agreed during brainstorming, in place of the ticket's "first open" example) |
| Expand all / collapse all available | Adaptive toggle in the section header |
| a11y: `aria-expanded`, keyboard, heading levels | Radix accordion + `<h3>` trigger headers fixing the h2→h4 skip |
| Print/export shows everything regardless of state | PDF is a separate render tree; browser print expands via `beforeprint` |
| Robust to schema changes | Pure array mapping, keys from `areaNumber`, tag mapping from `HCG_PRINCIPLES` |
| Layout must not hide thin sources (dev note) | Per-area sources block with explicit empty state |
