# HCC Source Coverage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the HCC analysis draw on all relevant knowledge-base documents — per-principle grounding, honest references, submission-driven retrieval, and a hard diversity floor — per `docs/superpowers/specs/2026-08-13-hcc-source-coverage-design.md`.

**Architecture:** A new `RetrievalService.research()` primitive (RRF merge → optional Mistral rerank → per-doc-capped, budget-packed brief with a global diversity floor, returning exactly-consumed sources) + a rewritten form-owned HCC pipeline with two generation strategies (`single-pass`, `per-area`+synthesis) behind one env switch, decided by a key-gated eval suite. Existing `search()` and Förtroendemodellen stay untouched.

**Tech Stack:** Next.js 16 app in `formsurf/`, Effect-TS services (see `.claude/skills/effect-ts/`), ChromaDB via `chromadb` v3.5 JS client, Mistral (LLM + embeddings + rerank), Vitest (unit `pnpm test`, integration `vitest run --config vitest.integration.config.ts`), Zod v4.

## Global Constraints

- All commands run from `/Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf` unless stated; use `pnpm exec …`.
- Integration tests read env ONLY from `formsurf/.env.test` (already present: `CHROMA_PORT=8000`, `CHROMA_COLLECTION_PREFIX=diag-`, real `MISTRAL_API_KEY`). ChromaDB must be running: `docker compose up -d chroma` from repo root.
- Do NOT start this repo's valkey (port 6379 is held by another project on this machine); storage falls back to in-memory when `VALKEY_HOST` is unset — that is fine everywhere in this plan.
- Never print or commit the `MISTRAL_API_KEY`. `.env.test`/`.env.local` are gitignored — keep it that way.
- Server modules start with `import "server-only"`; NEW pure helper modules must NOT import it (unit-testability). No barrel/index re-export files. No `@ts-ignore`. Match existing comment density — comments state constraints only.
- Embeddings/rerank: Mistral only. No new runtime dependencies.
- `RetrievalService.search()` behavior MUST NOT change (Förtroendemodellen + chat depend on it). `formsurf/src/forms/ai-risk-assessment/**` must not change except where a task explicitly says so.
- Commit after every task with the message given in the task (append the standard `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>` trailer).
- A formatting hook rewrites files on save; if an Edit's `old_string` misses after a save, re-Read the file first.

---

### Task 1: Extract pure knowledge-parsing helpers; accept `source:` frontmatter; widen the content hash

**Files:**
- Create: `src/lib/effect/services/knowledge-parsing.ts`
- Create: `src/lib/effect/services/knowledge-parsing.test.ts`
- Modify: `src/lib/effect/services/FormKnowledgeService.ts` (remove the moved helpers, import them; two `hashString(file.content)` call sites → `computeContentHash(file)`)

**Interfaces:**
- Consumes: existing `KnowledgeFrontmatter`, `KnowledgeFile` types (stay in `FormKnowledgeService.ts`).
- Produces (from `knowledge-parsing.ts`): `hashString(str: string): string`, `parseKnowledgeFile(rawContent: string, filename: string): { content; title; url: string | null; eurLexUri: string | null } | null`, `computeContentHash(file: Pick<KnowledgeFile, "content" | "title" | "url" | "eurLexUri">): string`, `extractHeadings(content: string)`, `buildHeadingPath(headings, chunkOffset): string` — all pure, no `server-only`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/effect/services/knowledge-parsing.test.ts
import { describe, expect, it } from "vitest";
import {
  computeContentHash,
  parseKnowledgeFile,
} from "./knowledge-parsing";

describe("parseKnowledgeFile", () => {
  it("reads url from `source:` frontmatter (the HCC corpus convention)", () => {
    const raw = `---\ntitle: "Blindsonemetoden | Digdir"\nsource: "https://www.digdir.no/innovasjon/blindsonemetoden/3583"\n---\nBody text.`;
    const parsed = parseKnowledgeFile(raw, "digdir-blindsonemetoden.md");
    expect(parsed?.url).toBe(
      "https://www.digdir.no/innovasjon/blindsonemetoden/3583",
    );
  });

  it("prefers `url:` over `source:` when both exist", () => {
    const raw = `---\ntitle: "T"\nurl: "https://a.example"\nsource: "https://b.example"\n---\nBody.`;
    expect(parseKnowledgeFile(raw, "t.md")?.url).toBe("https://a.example");
  });

  it("still returns null without a title", () => {
    expect(parseKnowledgeFile(`---\nurl: "https://a"\n---\nBody.`, "x.md")).toBeNull();
  });
});

describe("computeContentHash", () => {
  const base = { content: "Body.", title: "T", url: null, eurLexUri: null };
  it("changes when the url changes (metadata fixes must trigger reindex)", () => {
    expect(computeContentHash(base)).not.toBe(
      computeContentHash({ ...base, url: "https://a.example" }),
    );
  });
  it("is stable for identical input", () => {
    expect(computeContentHash(base)).toBe(computeContentHash({ ...base }));
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm exec vitest run src/lib/effect/services/knowledge-parsing.test.ts`
Expected: FAIL — module `./knowledge-parsing` not found.

- [ ] **Step 3: Create the module by MOVING helpers out of FormKnowledgeService.ts**

Move `hashString`, `parseKnowledgeFile`, `extractHeadings`, `buildHeadingPath` (currently `FormKnowledgeService.ts:163-253`) into the new file verbatim, then apply exactly two changes:

```ts
// src/lib/effect/services/knowledge-parsing.ts  (top of file — NO "server-only")
import matter from "gray-matter";
// KnowledgeFrontmatter gains `source` — edit the interface in FormKnowledgeService.ts:
//   readonly source?: string;   // synonym for url, used by new-knowledge/promote.py
// and import the type here.

// change 1 — inside parseKnowledgeFile's return:
    url: frontmatter.url ?? frontmatter.source ?? null,

// change 2 — new export:
/** Hash covers rendered metadata too, so frontmatter fixes self-deploy via incremental ingest. */
export function computeContentHash(
  file: Pick<KnowledgeFile, "content" | "title" | "url" | "eurLexUri">,
): string {
  return hashString(
    [file.content, file.title, file.url ?? "", file.eurLexUri ?? ""].join("\n"),
  );
}
```

In `FormKnowledgeService.ts`: delete the moved functions, add
`import { buildHeadingPath, computeContentHash, extractHeadings, parseKnowledgeFile } from "./knowledge-parsing";`
and replace BOTH `hashString(file.content)` call sites (full-reindex path ~line 509 and the incremental path — grep `hashString(file.content)`) with `computeContentHash(file)`. `KnowledgeFile`/`KnowledgeFrontmatter` types stay in `FormKnowledgeService.ts`; the new module imports the types from it (type-only import — no runtime cycle).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm exec vitest run src/lib/effect/services/knowledge-parsing.test.ts`
Expected: PASS (3+2 tests).

- [ ] **Step 5: Typecheck + full unit suite**

Run: `pnpm exec tsc --noEmit && pnpm test`
Expected: clean; no other unit test touches the moved helpers.

- [ ] **Step 6: Commit**

```bash
git add src/lib/effect/services/knowledge-parsing.ts src/lib/effect/services/knowledge-parsing.test.ts src/lib/effect/services/FormKnowledgeService.ts
git commit -m "fix(rag): accept source: frontmatter as url, widen content hash to metadata"
```

---

### Task 2: `chunkId`, per-call `minRelevance`, result clamp 50, pinned cosine space

**Files:**
- Modify: `src/lib/effect/services/FormKnowledgeService.ts` (`SourceDocument`, `SearchKnowledgeParams`, `searchKnowledge` ~lines 685-788, `createCollection` ~lines 495-504)
- Create: `tests/knowledge-search.integration.test.ts`

**Interfaces:**
- Produces: `SourceDocument` gains `readonly chunkId?: string` (format `${filename}#${chunk_index}`); `SearchKnowledgeParams` gains `readonly minRelevance?: number` (absent → existing 0.3 floor, so chat is unchanged; `0` → keep everything); `searchKnowledge` clamp becomes `Math.min(params.maxResults ?? 5, 50)`.
- Collection creation passes `configuration: { hnsw: { space: "cosine" } }` alongside the existing `metadata: { provider: providerName }`. (chromadb 3.5 exposes `configuration` on `createCollection`; if typings disagree, fall back to `metadata: { provider: providerName, "hnsw:space": "cosine" }`.)

- [ ] **Step 1: Write the failing integration test**

```ts
// tests/knowledge-search.integration.test.ts
import { Effect } from "effect";
import { beforeAll, describe, expect, it } from "vitest";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { ChromaProvider } from "@/lib/effect/services/ChromaProvider";
import { DiagRetrievalLayer } from "./diagnostics/diag-layer";

const COLLECTION = "diag-hcg-self-assessment-docs";

describe("searchKnowledge extensions", () => {
  beforeAll(async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        const fk = yield* FormKnowledgeService;
        const healthy = yield* fk.checkHealth();
        if (!healthy) return yield* Effect.dieMessage("chroma down — docker compose up -d chroma");
        yield* fk.ingestFormKnowledge("hcg-self-assessment");
      }).pipe(Effect.provide(DiagRetrievalLayer)),
    );
  }, 1_800_000);

  it("returns chunkId, honors minRelevance: 0, and clamps at 50 not 10", async () => {
    const r = await Effect.runPromise(
      Effect.gen(function* () {
        const fk = yield* FormKnowledgeService;
        return yield* fk.searchKnowledge({
          query: "human-centric digitalisation",
          collection: COLLECTION,
          maxResults: 30,
          minRelevance: 0,
        });
      }).pipe(Effect.provide(DiagRetrievalLayer)),
    );
    expect(r.documents.length).toBeGreaterThan(10); // old clamp would cap at 10
    for (const d of r.documents) {
      expect(d.chunkId).toMatch(/^.+#\d+$/);
    }
  });

  it("pins cosine space on newly created collections", async () => {
    const cfg = await Effect.runPromise(
      Effect.gen(function* () {
        const { client, embeddingFunction } = yield* ChromaProvider;
        const col = yield* Effect.promise(() =>
          client.getCollection({ name: COLLECTION, embeddingFunction }),
        );
        return (col as { configuration?: { hnsw?: { space?: string } } }).configuration;
      }).pipe(Effect.provide(DiagRetrievalLayer)),
    );
    expect(cfg?.hnsw?.space).toBe("cosine");
  });
});
```

- [ ] **Step 2: Run it to verify failure**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/knowledge-search.integration.test.ts`
Expected: FAIL — `documents.length` ≤ 10 (clamp) and `chunkId` undefined. (The cosine test may already pass — the embedding function's defaultSpace covers today's clients; the explicit pin protects against default drift. Keep it.)

- [ ] **Step 3: Implement**

In `searchKnowledge`: `const maxResults = Math.min(params.maxResults ?? 5, 50);`; in the `base` object add `chunkId: \`${metadata.filename}#${metadata.chunk_index}\`,`; the filter becomes `document.relevance >= (params.minRelevance ?? MIN_RELEVANCE)` (keep dropping `relevance === undefined`). Add `readonly chunkId?: string` to the `SourceDocument` base and `readonly minRelevance?: number` to `SearchKnowledgeParams`. In the full-reindex `createCollection` call add the `configuration` (or metadata fallback) shown above. NOTE: forcing existing local collections to re-create is NOT needed — provider-change/reindex handles new environments; do not add migration code.

- [ ] **Step 4: Re-run the test — PASS. Also run unit suite: `pnpm test` — chat paths unaffected.**

- [ ] **Step 5: Commit**

```bash
git add src/lib/effect/services/FormKnowledgeService.ts tests/knowledge-search.integration.test.ts
git commit -m "feat(rag): chunk identity, per-call relevance floor, wider clamp, pinned cosine space"
```

---

### Task 3: Pure ranking + packing module

**Files:**
- Create: `src/lib/effect/services/retrieval-packing.ts` (pure — NO `server-only`, NO Effect imports)
- Create: `src/lib/effect/services/retrieval-packing.test.ts`

**Interfaces:**
- Consumes: `SourceDocument` (type-only import from `./FormKnowledgeService`).
- Produces:

```ts
export type RankedChunk = {
  readonly chunkId: string;
  readonly docKey: string;              // filename (mediaType file) or url
  readonly fusedScore: number;
  readonly doc: SourceDocument;
};

/** Reciprocal-rank fusion of one-or-more result lists (k=60). Dedupes by chunkId, summing contributions. */
export function fuseRankings(
  lists: ReadonlyArray<ReadonlyArray<SourceDocument>>,
  k?: number,
): RankedChunk[];

export type PackResult = {
  readonly packed: ReadonlyArray<{ chunk: RankedChunk; tags: readonly string[] }>;
  readonly brief: string;                       // `[title]: content` entries joined "\n\n"
  readonly briefByTag: Readonly<Record<string, string>>;
  readonly stats: {
    readonly candidates: number;
    readonly packed: number;
    readonly distinctDocs: number;
    readonly truncatedCandidates: number;
  };
};

export function packBrief(params: {
  rankedByTag: Readonly<Record<string, ReadonlyArray<RankedChunk>>>; // sorted desc per tag
  maxChars: number;
  perDocCap: number;        // per doc PER TAG
  diversityFloor: number;   // GLOBAL distinct-doc minimum (when corpus allows)
}): PackResult;
```

Packing algorithm (deterministic; entry cost = `"[title]: content".length + 2`):
1. **Floor pass (global):** merge all tags' chunks, keep each chunk's best fusedScore; order documents by their best chunk's score desc (tie-break docKey asc); for each new document take its single best chunk (tag = the tag it ranked best in) until `diversityFloor` distinct docs are packed, the budget is exhausted, or docs run out.
2. **Round-robin pass:** cycle tags in `Object.keys(rankedByTag)` order; each visit takes that tag's next unpacked chunk that passes `perDocCap` for (tag, doc); already-packed chunks (by chunkId) just gain the tag; a tag with nothing left drops out; stop when all tags are exhausted or the next entry would exceed `maxChars`.
3. `briefByTag[tag]` = entries of packed chunks whose tags include `tag`, in packed order. `truncatedCandidates` = distinct candidate chunks not packed.

- [ ] **Step 1: Write the failing tests** — cover, with hand-built fixtures of ~12 chunks across 4 docs and 2 tags: (a) budget never exceeded (`brief.length <= maxChars`); (b) `perDocCap` respected per tag; (c) global floor: with `diversityFloor: 4` and a budget that fits ≥4 entries, all 4 docKeys appear even when one doc dominates scores; (d) a chunk ranked under both tags is packed once with both tags; (e) determinism (two calls → deep-equal results); (f) `fuseRankings` ranks a chunk appearing in two lists above single-list chunks of equal rank; (g) stats arithmetic (`candidates = packed + truncatedCandidates`). Write real `expect`s with the fixture values.

- [ ] **Step 2: Run to fail** — `pnpm exec vitest run src/lib/effect/services/retrieval-packing.test.ts` → module not found.

- [ ] **Step 3: Implement `retrieval-packing.ts`** per the algorithm above. Helper: `entryFor(doc) = \`[${doc.title}]: ${doc.content}\``; `docKeyOf(d) = d.mediaType === "file" ? d.filename : d.url`; chunks lacking `chunkId` fall back to `docKeyOf(d) + "#" + String(d.index)` (defensive only).

- [ ] **Step 4: Run to pass.** `pnpm exec tsc --noEmit` clean.

- [ ] **Step 5: Commit** — `git add src/lib/effect/services/retrieval-packing.*` ; `git commit -m "feat(rag): RRF fusion and budget packer with global diversity floor"`

---

### Task 4: `RetrievalService.research()`

**Files:**
- Modify: `src/lib/effect/services/analysis-types.ts` (new types), `src/lib/effect/services/RetrievalService.ts` (new method; `search()` untouched)
- Create: `tests/retrieval-research.integration.test.ts`

**Interfaces:**
- Produces in `analysis-types.ts`:

```ts
export type ResearchQuery = { readonly text: string; readonly tag: string };

export type ConsumedSource = SourceDocument & { readonly tags: readonly string[] };

export type ResearchOutput = {
  readonly brief: string;
  readonly briefByTag: Readonly<Record<string, string>>;
  readonly sources: readonly ConsumedSource[];   // exactly the chunks inside brief, index = packed order
  readonly stats: {
    readonly candidates: number;
    readonly packed: number;
    readonly distinctDocs: number;
    readonly truncatedCandidates: number;
  };
};
```

- Produces on the service: `research(params: { collection: string; queries: readonly ResearchQuery[]; budget: { maxChars: number }; perDocCap?: number; diversityFloor?: number; rerank?: boolean }): Effect.Effect<ResearchOutput, ChromaConnectionError | ChromaQueryError | AIError>`.
- Behavior: per query `knowledge.searchKnowledge({ query: q.text, collection, maxResults: 20, minRelevance: 0 })` with `{ concurrency: queries.length }`; group results by tag; per tag `fuseRankings(listsOfThatTag)`; if `rerank === true` and a tag has >1 candidates, call the existing `mistralRerank(queryText, contents, contents.length)` to reorder that tag's fused list — on `AIError`, `Effect.logWarning` and keep RRF order (`Effect.catchTag("AIError", …)`); `packBrief({ rankedByTag, maxChars: budget.maxChars, perDocCap: perDocCap ?? 2, diversityFloor: diversityFloor ?? 8 })`; map to `ResearchOutput` (`sources[i] = { ...packed[i].chunk.doc, index: i, tags: packed[i].tags }`); wrap in `Effect.withSpan("retrieval.research", { attributes: { collection, queries: queries.length, ...stats } })` and `Effect.log` one line with the stats.

- [ ] **Step 1: Write the failing integration test** (reuses the ingested `diag-hcg-self-assessment-docs` from Task 2's beforeAll pattern):

```ts
// tests/retrieval-research.integration.test.ts — same beforeAll ingest as Task 2's test
it("packs a diversified, honest, budgeted brief", async () => {
  const out = await Effect.runPromise(
    Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      return yield* retrieval.research({
        collection: COLLECTION,
        queries: [
          { text: "proactive anticipatory governance foresight", tag: "sections.prompt-7" },
          { text: "privacy transparency data minimisation", tag: "sections.prompt-8" },
          { text: "human-centric digitalisation Nordic compass", tag: "background" },
        ],
        budget: { maxChars: 12_000 },
        diversityFloor: 6,
      });
    }).pipe(Effect.provide(DiagRetrievalLayer)),
  );
  expect(out.brief.length).toBeLessThanOrEqual(12_000);
  expect(out.stats.distinctDocs).toBeGreaterThanOrEqual(6);      // hard floor
  for (const s of out.sources) expect(out.brief).toContain(s.content); // honesty
  expect(new Set(out.sources.map((s) => s.index)).size).toBe(out.sources.length); // indexes unique
  for (const s of out.sources) expect(s.tags.length).toBeGreaterThan(0);          // every source attributed
  expect(Object.keys(out.briefByTag).sort()).toEqual(["background", "sections.prompt-7", "sections.prompt-8"]);
  const foresight = out.sources.filter((s) => s.tags.includes("sections.prompt-7"));
  expect(foresight.some((s) => "filename" in s && s.filename.includes("fremsyn"))).toBe(true);
});
```

- [ ] **Step 2: Run to fail** (method missing) — integration config command as in Task 2.
- [ ] **Step 3: Implement** per Behavior above. Import `fuseRankings`/`packBrief` from `./retrieval-packing`.
- [ ] **Step 4: Run to pass.** Then run `tests/retrieval.integration.test.ts` too — `search()` regressions are a hard stop.
- [ ] **Step 5: Commit** — `git commit -m "feat(rag): RetrievalService.research — fused, reranked, budget-packed retrieval"` (add the three touched files).

---

### Task 5: HCC query planner (pure, submission-driven)

**Files:**
- Create: `src/forms/hcg-self-assessment/query-planner.ts` (pure — no `server-only`)
- Create: `src/forms/hcg-self-assessment/query-planner.test.ts`

**Interfaces:**
- Consumes: `getSectionFieldMap` from `@/lib/schemas/types`; `hcgSelfAssessmentSchema` from `./schema`; principle titles/descriptions from `./messages/en.json` (static import — English seeds are correct for this corpus; the user's answers carry their own locale).
- Produces: `HCG_PRINCIPLES: ReadonlyArray<{ tag: string; number: number; title: string }>` (tags `sections.prompt-1`…`-8`, titles from messages), `BACKGROUND_TAG = "background"`, and:

```ts
export function planQueries(
  formData: Record<string, FieldValue>,
): ResearchQuery[];  // 8 principle queries + 1 background query, each ≤ 600 chars
```

Query text per principle: `${title}. ${description}. Submission: ${answers}` where `answers` joins that section's non-empty `formData` values (via `getSectionFieldMap(hcgSelfAssessmentSchema)[tag]`), skipping values `"dont-know"` and `"not-relevant"`; truncate the whole query at 600 chars. Background query (tag `background`): `"Human-centric compass Nordic DigiGov OECD human-centred administrative services EU digital rights declaration"` plus the `sections.context` answers, same truncation.

- [ ] **Step 1: Write failing tests** — (a) returns 9 queries with the 8 expected tags + `background`; (b) answers for `prompt-7` fields appear in the `sections.prompt-7` query text (build formData from two real field names printed by `getSectionFieldMap(hcgSelfAssessmentSchema)["sections.prompt-7"]` — assert on the injected VALUES, not field names); (c) every query ≤ 600 chars given absurdly long answers; (d) `"dont-know"` values are excluded.
- [ ] **Step 2: Run to fail** — `pnpm exec vitest run src/forms/hcg-self-assessment/query-planner.test.ts`.
- [ ] **Step 3: Implement.** If the schema module drags in `server-only` transitively and the unit run fails on import, mock it at the top of the test with `vi.mock("server-only", () => ({}))` (pattern already used in `tests/vitest.integration.setup.ts`).
- [ ] **Step 4: Run to pass; `pnpm exec tsc --noEmit`.**
- [ ] **Step 5: Commit** — `git commit -m "feat(hcg): submission-driven per-principle query planner"`.

---

### Task 6: Rewrite HCC `analyze()` — research + two strategies + telemetry

**Files:**
- Modify: `src/forms/hcg-self-assessment/report-schema.ts` (extract two named sub-schemas, no shape change)
- Modify: `src/forms/hcg-self-assessment/analyze.ts` (Phase 0 + strategies; keep `ANALYSIS_SYSTEM_PROMPT` verbatim — it is client-approved copy)
- Create: `tests/helpers/recording-generation.ts` (move the recording layer out of `tests/diagnostics/diag-layer.ts`; diagnostics re-import from the new location)
- Create: `tests/hcg-analyze.integration.test.ts`

**Interfaces:**
- `report-schema.ts` gains (composed unchanged into `hcgAnalysisReportSchema`):

```ts
export const assessmentSummarySchema = z.object({ /* the existing inline object at lines 107-123, moved verbatim */ });
export const reportMetadataSchema = z.object({ /* the existing inline metadata object at lines 137-145, moved verbatim */ });
```

- `analyze.ts` (same exported signature as today):
  - Phase 0: `retrieval.research({ collection: input.knowledgeCollection, queries: planQueries(input.formData), budget: { maxChars: 32_000 }, perDocCap: 2, diversityFloor: 8, rerank: true })`.
  - Strategy selection: `const strategy = process.env.HCG_ANALYSIS_STRATEGY === "single-pass" ? "single-pass" : "per-area";`
  - **single-pass:** one `generation.generateObject({ schema: hcgAnalysisReportSchema, system: SYSTEM+language, prompt: \`## Research Context …\n\n${research.brief}\n\n${input.prompt}\`, temperature: 0.15 })` — the existing call with the packed brief.
  - **per-area:** Phase 1 — `Effect.all(HCG_PRINCIPLES.map(p => generation.generateObject({ schema: areaAssessmentSchema, system: SYSTEM+language, temperature: 0.15, prompt: \`## Research Context for "${p.title}" (background material — summarise, never quote)\n\n${research.briefByTag[p.tag] ?? ""}\n\n${research.briefByTag[BACKGROUND_TAG] ?? ""}\n\n${input.prompt}\n\nAssess ONLY principle ${p.number}: "${p.title}". Set areaNumber to ${p.number}.\` })), { concurrency: 8 })`, then sort by `areaNumber`. Phase 2 — one `generateObject` with `z.object({ assessmentSummary: assessmentSummarySchema, implementationRecommendations: z.array(implementationCategorySchema), metadata: reportMetadataSchema })`, prompt = submission + `JSON.stringify` of the 8 area results (NOT raw sources) + instruction to synthesise consistently with them. Assemble `{ assessmentSummary, areaAssessments, implementationRecommendations, metadata }`.
  - Return `{ report, sources: research.sources }`. Wrap the whole `Effect.gen` in `Effect.withSpan("hcgSelfAssessment.analyze", { attributes: { strategy } })`; replace the Phase-0 log with one line including `research.stats` (packed/candidates/distinctDocs/truncatedCandidates) — the silent truncation must be impossible to reintroduce unnoticed.

**Note for the implementer:** `recordedGenerations` in the recording layer must also capture `schema` identity is NOT needed — count and prompts suffice for the tests below.

- [ ] **Step 1: Move the recording layer** from `tests/diagnostics/diag-layer.ts` to `tests/helpers/recording-generation.ts` (exports `RecordingGenerationLayer`, `recordedGenerations`; the dummy report object moves with it). Update `tests/diagnostics/hcg-source-coverage.integration.test.ts` imports. Run the diagnostics file (Probe A only needs to compile) via `pnpm exec vitest run --config vitest.integration.config.ts tests/diagnostics/hcg-source-coverage.integration.test.ts` — still green.

- [ ] **Step 2: Write the failing integration test**

```ts
// tests/hcg-analyze.integration.test.ts — beforeAll ingest as in Task 2; afterEach vi.unstubAllEnvs()
it("per-area strategy: 9 research-driven generation calls, honest sources", async () => {
  vi.stubEnv("HCG_ANALYSIS_STRATEGY", "per-area");
  recordedGenerations.length = 0;
  const result = await Effect.runPromise(
    analyze({
      formData: { organizationName: "Diag Agency", projectName: "Diag" },
      prompt: "## Form Submission Data\n\n- **q17**: We run user interviews before major changes",
      locale: "en",
      knowledgeCollection: COLLECTION,
    }).pipe(Effect.provide(Layer.mergeAll(DiagRetrievalLayer, RecordingGenerationLayer))),
  );
  expect(recordedGenerations).toHaveLength(9); // 8 areas + 1 synthesis
  const distinctDocs = new Set(result.sources.map((s) => ("filename" in s ? s.filename : s.url)));
  expect(distinctDocs.size).toBeGreaterThanOrEqual(8);            // diversity floor
  expect(result.sources.length).toBeLessThan(60);                  // no 111-chunk stuffing
  expect(result.report.areaAssessments).toHaveLength(8);
});

it("single-pass strategy: exactly 1 generation call with the packed brief", async () => {
  vi.stubEnv("HCG_ANALYSIS_STRATEGY", "single-pass");
  recordedGenerations.length = 0;
  await Effect.runPromise(/* same analyze call */);
  expect(recordedGenerations).toHaveLength(1);
  expect(recordedGenerations[0].prompt.length).toBeGreaterThan(8_000); // old cap is gone
});
```

(The dummy report in the recording layer must satisfy `areaAssessmentSchema` consumers: give it a valid `areaAssessment`-shaped object when the schema asks for one — simplest is returning a fixed object that structurally covers BOTH shapes, as today's dummy does for the full report; extend it with the area fields `areaName/areaNumber/practiceLevel/riskLevel/score/summary/keyObservations/recommendations` and the Phase-2 fields so property access never explodes.)

- [ ] **Step 3: Run to fail** (analyze still uses `RESEARCH_QUERIES`/`MAX_BRIEF_CHARS`).
- [ ] **Step 4: Implement** — extract the two sub-schemas, rewrite `analyze.ts` per the interface block (delete `RESEARCH_QUERIES`, `MAX_BRIEF_CHARS`, the dedup loop, and the truncation; keep the system prompt block verbatim).
- [ ] **Step 5: Run to pass**; `pnpm exec tsc --noEmit`; `pnpm test`.
- [ ] **Step 6: Commit** — `git add -A src/forms/hcg-self-assessment tests/helpers/recording-generation.ts tests/hcg-analyze.integration.test.ts tests/diagnostics/diag-layer.ts tests/diagnostics/hcg-source-coverage.integration.test.ts` ; `git commit -m "feat(hcg): research-driven analyze with per-area and single-pass strategies"`.

---

### Task 7: Honest references rendering (web + PDF)

**Files:**
- Modify: `src/forms/hcg-self-assessment/citation-utils.ts`, `src/forms/hcg-self-assessment/report-component.tsx` (ReferencesSection ~lines 417-460), `src/forms/hcg-self-assessment/report-pdf.tsx` (~lines 473-484)
- Create: `src/forms/hcg-self-assessment/citation-utils.test.ts`

**Interfaces:**
- `citation-utils.ts` replaces `getAllSourcesForReferences` with:

```ts
export type ReferenceEntry = {
  readonly docKey: string;
  readonly title: string;
  readonly link: string | null;
  readonly chunkCount: number;
};

/** One entry per document, packed order preserved, link from url-typed sources. */
export function getReferenceEntries(
  sources: readonly SourceDocument[],
): ReferenceEntry[];
```

Grouping key: `mediaType === "file" ? filename : url`. `formatSource` is deleted (folded into entries). Update BOTH renderers to map `getReferenceEntries(sources)`; accordion `key`/`value` use `docKey`; the numbered square shows the entry's 1-based position; the row shows `title` and, when `link` is present, the existing external-link affordance the component already renders for `type === "url"`.

- [ ] **Step 1: Write failing unit tests** — 5 sources across 2 docs (one url-typed, one file-typed) → 2 entries, order = first appearance, `chunkCount` 3/2, link only on the url doc; empty input → `[]`.
- [ ] **Step 2: Run to fail.** `pnpm exec vitest run src/forms/hcg-self-assessment/citation-utils.test.ts`
- [ ] **Step 3: Implement util; update both renderers.** Do not touch `ai-risk-assessment/citation-utils.ts` (same-named function, different form — intentionally left alone).
- [ ] **Step 4: Run to pass; `pnpm exec tsc --noEmit` (catches renderer prop drift); `pnpm test`.**
- [ ] **Step 5: Commit** — `git commit -m "fix(hcg): references list one linked row per document"`.

---

### Task 8: Repair the silently-skipping integration scripts

**Files:**
- Modify: `formsurf/package.json` (`test:integration`, `test:integration:up`, `test:integration:down`), `formsurf/.env.test.example`, `tests/helpers/env.ts`, `tests/helpers/live-layer.ts`

**Interfaces:** none new — infrastructure repair. The deleted `docker-compose.test.yml` is referenced by all three scripts; the surviving stack is the root `docker-compose.yml` (chroma **8000**, valkey **6379**).

- [ ] **Step 1:** Update scripts:
```json
"test:integration:up": "docker compose -f ../docker-compose.yml up -d --wait chroma valkey",
"test:integration": "pnpm test:integration:up && tsx tests/setup-test-chroma.ts && vitest run --config vitest.integration.config.ts",
"test:integration:down": "docker compose -f ../docker-compose.yml stop chroma valkey",
```
- [ ] **Step 2:** Defaults `8001`→`8000` and `6380`→`6379` in `tests/helpers/env.ts` and `tests/helpers/live-layer.ts`; fix the hint strings in `env.ts` and the comments in `.env.test.example` to name `docker compose up -d chroma valkey` and the real ports.
- [ ] **Step 3:** Verify: `pnpm exec vitest run --config vitest.integration.config.ts tests/retrieval.integration.test.ts` now RUNS (not skips) with chroma up. Valkey-gated suites may still skip on this machine (port 6379 is occupied by another project) — that is environmental; do not chase it, but confirm the skip message now shows the correct setup command.
- [ ] **Step 4: Commit** — `git commit -m "fix(tests): point integration stack at the live compose file and real ports"`.

---

### Task 9: Eval suite — golden cases, strategy comparison, Förtroendemodellen baseline

**Files:**
- Create: `tests/evals/hcg-analysis.eval.integration.test.ts`
- Create: `tests/evals/ai-risk-baseline.eval.integration.test.ts`
- Modify (results only): `docs/superpowers/specs/2026-08-13-hcc-source-coverage-design.md` §4

**Interfaces:**
- Consumes: real Mistral (`describe.skipIf(!process.env.MISTRAL_API_KEY)`), `analyze` from both forms, `DiagRetrievalLayer`, real `GenerationService` via `RealGenerationLayer` from `tests/diagnostics/diag-layer.ts`.
- Golden case fixture (in the HCG eval file):

```ts
const GOLDEN_FORESIGHT_PRIVACY = {
  formData: {
    organizationName: "Eval Agency",
    projectName: "Proactive services pilot",
    // Fill EVERY field of sections.prompt-7 and sections.prompt-8. Discover the
    // exact field names first (they are stable schema keys):
    //   pnpm exec tsx -e "import('./src/forms/hcg-self-assessment/schema.js')" — or simpler,
    //   add a temporary console.log(getSectionFieldMap(hcgSelfAssessmentSchema)) in the
    //   query-planner unit test from Task 5 and copy the two arrays.
    // Values: realistic free-text/likert answers about scenario planning, future
    // personas, data minimisation, and consent control (sv or en — either works).
  },
  // prompt: build it from formData exactly like the analyze integration test does:
  //   "## Form Submission Data\n\n" + Object.entries(formData).map(([k,v]) => `- **${k}**: ${v}`).join("\n")
  locale: "sv",
  // facit: at least one doc from each group must be among consumed sources
  facit: [
    ["digdir-fremsyn", "digdir-scenarioutvikling", "digdir-fremtidspersonas", "digdir-dette-er-fremsyn"], // foresight family (filename substring match)
    ["eu-declaration-digital-rights", "OECD-LEGAL-0503"],                                                  // privacy/rights family
  ],
};
```

- [ ] **Step 1: Write the HCG eval** — for BOTH strategies (`vi.stubEnv` per test): run real `analyze()`, then assert (a) **facit recall**: every facit group has ≥1 matching consumed filename — this is the ticket's acceptance case (≥2 distinct required docs); (b) **diversity**: ≥8 distinct docs; (c) **honesty**: with real generation there is no recording layer, so assert what sources alone can prove — `sources.length === new Set(sources.map(s => s.chunkId ?? s.index)).size` (no duplicates) and `sources.length < 60` (no coverage-stuffing); the mechanical `sources ⊆ brief` invariant is already locked by Task 4's integration test; (d) **latency** `< 120_000` ms, logged. Write both reports to `tests/evals/.output/<strategy>-report.json` (gitignored — add `tests/evals/.output/` to `formsurf/.gitignore`) for manual coherence review, and `console.log` a compact metrics table.
- [ ] **Step 2: Write the Förtroendemodellen baseline** — `beforeAll` ingests `ai-risk-assessment` via `DiagRetrievalLayer` (~1.3k chunks, one-time); run its real `analyze()` with a minimal realistic `AnalysisInput` (pattern: `tests/services/analysis-pipeline.integration.test.ts`, but pointing at `diag-ai-risk-assessment-docs`); assert report structure + `sources.length > 0` + `≥ 2` distinct docs + `/§\d+/` citations present; log latency. This is the "no negative impact" guard — it exercises `search()` end-to-end after all shared-service changes.
- [ ] **Step 3: Run both** — `pnpm exec vitest run --config vitest.integration.config.ts tests/evals/` (expect several minutes). Both must pass.
- [ ] **Step 4: Read the two HCG reports** in `tests/evals/.output/`, compare coherence (does per-area + synthesis read as one document? does single-pass cover all areas with substance?) and the metrics table; **record numbers + the chosen default strategy in spec §4**. Keep `per-area` as default unless it clearly loses.
- [ ] **Step 5: Commit** — `git add tests/evals .gitignore ../docs/superpowers/specs/2026-08-13-hcc-source-coverage-design.md` (paths relative to formsurf; adjust) ; `git commit -m "test(evals): golden-set source-coverage evals + förtroendemodellen baseline"`.

---

### Task 10: Update the diagnostics suite to the new pipeline

**Files:**
- Modify: `tests/diagnostics/hcg-source-coverage.integration.test.ts`

**Interfaces:** consumes `planQueries` and `retrieval.research()` from Tasks 4-5.

- [ ] **Step 1:** Keep Probe A (corpus state) unchanged — but its `url=NO` line should now report `url=yes` for 20+ docs after re-ingest (Task 1's widened hash forces the per-file reindex automatically in `beforeAll`). Tighten: `expect(withUrl.length).toBeGreaterThanOrEqual(20)`.
- [ ] **Step 2:** Replace Probes B/C (which copied the deleted `RESEARCH_QUERIES`) with: Probe B′ — `planQueries` on a sample submission → `research()` → print per-tag distinct docs + stats; assert `stats.distinctDocs >= 8` and `brief.length <= 32_000`. Probe C′ — real `analyze()` with `RecordingGenerationLayer` (import from `tests/helpers/recording-generation.ts`): print docs-the-model-sees per generation call; assert every principle tag's prompt is non-empty. Keep Probe D as-is.
- [ ] **Step 3:** Run the file (key present → Mistral mode): all probes pass; skim the printed evidence — this is the before/after artifact for the ticket.
- [ ] **Step 4: Commit** — `git commit -m "test(diagnostics): probe the research-driven pipeline"`.

---

### Task 11: Finalize — full verification, docs, ticket evidence

**Files:**
- Modify: `docs/hcc-single-source-root-cause.md` (status), `CLAUDE.md` (RetrievalService row), `README.md` only if it names the removed scripts.

- [ ] **Step 1:** Full local gate, from `formsurf/`: `pnpm exec tsc --noEmit && pnpm lint && pnpm test && pnpm exec vitest run --config vitest.integration.config.ts` (chroma up; valkey suites may env-skip). All green or explained.
- [ ] **Step 2:** Update `docs/hcc-single-source-root-cause.md`: add a "Fixed" section listing the shipped mechanism (research(), strategies, honest references) and paste the eval metrics table from Task 9. Update `CLAUDE.md`'s `RetrievalService` row: "Coverage-aware search, Mistral rerank, document browsing" → "Budget-packed multi-query research (RRF + rerank + diversity floor), legacy search, document browsing".
- [ ] **Step 3:** Telemetry acceptance check (manual, ~5 min): `pnpm dev` + one HCC submission in the browser; confirm AI SDK DevTools (http://localhost:4983) shows the 9 generation calls with multi-source research context; screenshot or note for the ticket.
- [ ] **Step 4:** Commit remaining docs — `git commit -m "docs: record fix + eval results for HCC source coverage"` — and stop. Do NOT push or open a PR without the user's go-ahead.
