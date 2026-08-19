# Root cause: HCC analysis uses only one knowledge source

**Ticket:** "Vid generering av analysen i Human Centered Compass hämtas och används
endast en källa, trots att kunskapsbanken innehåller flera relevanta dokument."

**Status:** Root cause identified and empirically confirmed, 2026-08-13. **Fixed,
2026-08-14** — see "Fixed (2026-08-14)" below.
**Branch:** `fix/hcc-analysis-source-coverage`
**Scope:** `hcg-self-assessment` only. Förtroendemodellen (`ai-risk-assessment`) has a
separate `analyze()` implementation and is unaffected by HCC-local causes; shared-code
causes are flagged below.

## Method

A diagnostic suite (`formsurf/tests/diagnostics/hcg-source-coverage.integration.test.ts`)
exercises the **real** pipeline — `FormKnowledgeService` ingestion, `RetrievalService.search`,
and the actual `analyze()` — against a real local ChromaDB with the real 23-document HCC
corpus. The only instrumented boundary is a recording probe at the `GenerationService`
LLM call, which captures the exact prompt the model receives. No pipeline logic is mocked.

Run with production-identical Mistral embeddings (requires `MISTRAL_API_KEY` in
`formsurf/.env.test`) or, without a key, with a local ONNX embedder (same code paths,
indicative-only score magnitudes):

```bash
docker compose up -d chroma
pnpm -C formsurf exec vitest run --config vitest.integration.config.ts \
  --disable-console-intercept --silent=false \
  tests/diagnostics/hcg-source-coverage.integration.test.ts
```

## Measured evidence (Mistral mode, production-accurate)

| Boundary | Measurement |
| --- | --- |
| Ingestion | 23/23 files, 1,514 chunks, all metadata present. **Not** an ingestion bug. |
| Raw ANN, query 1 | Top **10/10** hits from the same document ("A small step for digitalisation…"), rel 0.82–0.86 |
| Relevance floor (0.3, applied twice) | mistral-embed cosines for *everything* sit at 0.75–0.92 → **the floor filters nothing** |
| Coverage pass | Adds ~20–22 one-chunk shards per query → all 23 docs "represented" |
| `analyze()` sources | **111 chunks / 23 docs** returned → rendered as 111 unlinked rows in "Further Reading" |
| Brief for the model | 98,213 chars → **hard-truncated to 8,000** (`MAX_BRIEF_CHARS`) |
| What the model sees | **8 full + 1 partial chunks from 6 docs**; the only multi-chunk doc in view is "A small step…" (4 chunks). 102/111 chunks silently dropped |
| End-to-end | Real generation succeeds (8 areas, sv locale, 79s total) — the failure is *quality*, not errors |

## Root-cause chain

1. **Primary — silent brief truncation** (`formsurf/src/forms/hcg-self-assessment/analyze.ts:34,177-182`).
   The research brief is sliced at 8,000 characters (~8 chunks) with no logging and no
   packing strategy. 92% of retrieved content is discarded. Because sources are
   assembled **query-major**, the surviving window is query #1's top-4 — all from one
   document — plus a few one-chunk coverage shards. The analysis text is therefore
   substantively grounded in a single source.

2. **ANN concentration, no per-document diversification** (`analyze.ts:153-161`).
   Generic thematic queries with `maxResults: 4` land entirely inside the single most
   on-topic document (measured: 10/10 raw hits for query 1). Nothing groups or caps
   results per document.

3. **The "coverage-aware" mechanism cannot do its job** (`formsurf/src/lib/effect/services/RetrievalService.ts:158-188`, shared code).
   It re-filters each missing document's best chunk at the same relevance floor that
   excluded the document initially. In mistral-embed space the floor passes everything,
   so coverage degrades into indiscriminately appending all 23 docs — inflating the
   *displayed* source list while the model's 8,000-char window never grows. (With other
   embedding spaces the floor can instead nullify coverage entirely — measured with the
   local embedder: 0 docs added for a weak query.) Either way, "coverage" never
   influences what the model actually reads.

4. **Retrieval is decoupled from the submission** (`analyze.ts:40-48`).
   The 7 queries are hardcoded English constants; `formData` and locale never affect
   retrieval. The ticket's repro premise — form content touching several documents —
   cannot influence source selection.

5. **Display ≠ reality** (`analyze.ts:205`, `report-component.tsx:420-431`, `citation-utils.ts:10-20`).
   The report returns and renders *all* retrieved chunks as "sources" (111 accordion
   rows, titles repeated 2–11×, deduplication keys on an always-unique index) while the
   model consumed 8. Telemetry (AI SDK DevTools) shows the truth: one `generateObject`
   call whose research context is dominated by one document.

## Hypotheses from the ticket — verdicts

| Hypothesis | Verdict |
| --- | --- |
| Step count limits tool calls in analysis | **No.** The analysis flow has no agentic loop at all; `stepCountIs` exists only in the chat flow. The research agent built for analysis (`research-agent.ts`) is dead code with zero call sites. |
| Top-k / retrieval settings too small, no per-source diversification | **Partially.** `maxResults: 4` + no diversification is real (cause 2), but the dominant factor is the brief truncation (cause 1). |
| Structured-output simplification dropped multi-source support | **Context, not cause.** HCC's citation schema was deliberately removed (`b1a52fc`); sources flow out-of-band into "Further Reading". This creates the display-honesty gap (cause 5) but does not restrict retrieval. |
| Prompt doesn't encourage broader search | **No effect on retrieval** (queries are static), though the single-pass prompt gives the model no mechanism to request more sources. |
| Ingestion/metadata problem in ChromaDB | **No.** 23/23 docs, 1,514 chunks verified. One adjacent bug: all 23 files use `source:` frontmatter but the parser reads only `url:` (`FormKnowledgeService.ts:203`), so every reference renders unlinked (regression of HCG-004 intent). |

## Additional confirmed defects (fix-adjacent)

- `source:` vs `url:` frontmatter mismatch → 0/23 sources carry links.
- Dedup key `${title}:${content.slice(0, 80)}` collides when heading paths exceed 80
  chars (3 measured collisions) — distinct chunks silently merged. Same expression in
  `ai-risk-assessment/analyze.ts:182` (shared pattern).
- References UI renders one row per chunk; its "dedup" keys on the unique `index`.
- `relevance = 1 − distance` (`FormKnowledgeService.ts:743`) is distance-space-dependent;
  the collection never pins `hnsw:space`. Current chromadb 3.5 clients get `cosine` via
  the embedding function's `defaultSpace()`, so relevance ≈ cosine today, but older/newer
  defaults change the scale under the same code. Should be pinned explicitly.
- Coverage's "represented" set mixes URLs and filenames (`RetrievalService.ts:159-168`) —
  latent double-fetch bug once `url:` metadata is fixed.
- Integration-test scripts reference the deleted `docker-compose.test.yml` and stale
  ports (8001/6380), so the existing retrieval suites silently skip — no safety net
  would have caught this regression. There are no retrieval/synthesis quality evals
  anywhere in the project.

## Open items

- How the deployed frontend resolves `CHROMA_HOST` (nothing in the repo sets it; code
  defaults to `localhost:8000`) — presumably a manually created Upsun variable. Verify
  which environment the client's repro ran against. **Still open** — infra question,
  outside this branch's scope.
- Acceptance criterion "verified via AI SDK DevTools telemetry" — reproduce once in
  `next dev` with DevTools after the fix, showing multi-source research context.
  **Deferred to the user** — see "Fixed (2026-08-14)" below for why the criterion is
  already evidenced programmatically.

## Fixed (2026-08-14)

Full plan: `docs/superpowers/plans/2026-08-13-hcc-source-coverage.md`. Design:
`docs/superpowers/specs/2026-08-13-hcc-source-coverage-design.md` (§4 has the complete
measured-results history, including the Task 9.5 amendment below).

### Shipped mechanism

- **`RetrievalService.research()`** (new method; `search()` — used by chat and
  Förtroendemodellen — is untouched): fan-out per tagged query → **reciprocal-rank
  fusion (RRF)** across queries sharing a tag → optional Mistral rerank on the fused
  candidates → a **budget packer** that splits the character budget proportionally
  across tags, applies a **per-document cap** (chunks per doc per tag), and reserves
  one slot per document for a **global diversity floor** (the best chunk of each of the
  top-N distinct documents by fused rank, before any document is allowed a second
  chunk) — so a handful of large, on-topic documents can no longer crowd out every
  smaller one. Chunk identity is now a stable `filename#chunk_index` key, replacing the
  old `${title}:${content.slice(0, 80)}` dedup key that collided on long shared heading
  paths. The collection's `hnsw:space` is pinned to `cosine` explicitly at creation
  time, so relevance no longer silently rides the embedding client's default.
- **Dual queries per principle** (`hcg-self-assessment/query-planner.ts`): each of the
  8 principle tags now gets *two* queries — `title. description` (principle-focused, no
  submission text) and `title. Submission: <answers>` (short, submission-only) — plus
  one untagged background query (17 total). `research()` needed no service change to
  support this: it already RRF-fuses multiple query result lists within one tag. This
  was the fix for the load-bearing eval gap (see "Amendment" in spec §4): a single long
  composite query per principle let its own *description* text drown the topical
  signal, so small, precisely-on-topic documents never entered the candidate pool at
  all, regardless of packing or diversity-floor logic downstream.
- **Per-area default strategy with a synthesis phase** (`hcg-self-assessment/analyze.ts`,
  `HCG_ANALYSIS_STRATEGY=per-area` default, `single-pass` kept for eval comparison):
  Phase 0 runs one `research()` call across all 17 queries; Phase 1 runs 8 parallel
  `generateObject` calls, one per principle, each scoped to that principle's sub-brief
  plus the shared background sub-brief; Phase 2 synthesizes the executive summary and
  implementation recommendations **from the actual Phase 1 outputs**, not from raw
  sources — the mechanism that keeps the final report coherent as one document instead
  of eight independent fragments. The per-area prompt also carries an honesty clause:
  if a principle's section has no relevant submission answers, the model must not infer
  practice — it assigns `practiceLevel: "early"` and says so, rather than defaulting to
  a flattering `moderate` guess.
- **Honest, doc-grouped linked references**: `getReferenceEntries`
  (`hcg-self-assessment/citation-utils.ts`) now groups the *consumed* chunks (not the
  full retrieved pool) into one entry per document, in first-appearance (packed) order,
  with `chunkCount` aggregated per document and `link` populated from `url`-typed
  sources — now non-null for `source:`-frontmatter files too, since the parser accepts
  `source:` as a synonym for `url:`. Both the web `ReferencesSection`
  (`report-component.tsx`) and the PDF renderer (`report-pdf.tsx`) consume the same
  `ReferenceEntry[]`, so the report's source list is exactly what the model read, not
  everything retrieval touched. (`getAllSourcesForReferences` is a different, untouched
  helper in the `ai-risk-assessment` form; no "used in area X" badge exists — that idea
  was dropped as YAGNI during planning.)

### Final measured metrics (Task 9.5, dual-query planner — the shipped state)

Real Mistral (embeddings + generation), golden HCC submission (every question of
`sections.prompt-7`/`sections.prompt-8` answered plus rich free-text context, locale
`sv`), rerank off (`RESEARCH_RERANK = false`; Mistral's `/v1/rerank` 404s on this
account — tracked as a separate ticket, RRF-only path is what's measured here).

| Metric | per-area (default) | single-pass |
| --- | --- | --- |
| Facit `foresight` | ✅ 1 doc (`digdir-fremsyn-sammenhengende-tjenester.md`) | ✅ 1 doc (same) |
| Facit `privacy-rights` | ✅ 2 docs (OECD-LEGAL-0503 + EU declaration) | ✅ 2 docs (same) |
| Distinct docs consumed | 8 | 8 |
| Latency | 87.0 – 105.0 s (inside the ~120 s goal) | 170.1 – 185.6 s (misses the ~120 s goal; non-default) |

Förtroendemodellen (`ai-risk-assessment`) baseline, unaffected by this branch (its
`analyze()` still uses the untouched `search()` path): **43.2 s, all 3 corpus documents
consumed across 39 chunks, 355 inline `[§N]` citation tokens over 11 distinct source
indexes** — no regression.

Both facit groups were red (`foresight` 0 docs in both strategies) after the first
framework/pipeline pass (Task 9) and went green after the Task 9.5 dual-query
remediation, with no eval assertion weakened to get there. Full before/after tables,
the root-cause diagnosis of *why* the dual query fixes it (the query's own description
text was the confound, not query length per se), and the per-area scoring-discrimination
caveat (improved but not solved — tracked as a known limitation, not a regression) are
in spec §4's "Amendment — dual-query planner (Task 9.5, 2026-08-13)".

### Acceptance criterion: AI SDK DevTools telemetry

The ticket's acceptance criterion — "verified via AI SDK DevTools telemetry, showing
multi-source research context" — is evidenced programmatically rather than by an
interactive `next dev` session in this environment (this machine's `.env.development`
points `VALKEY_HOST` at a port used by another project's Valkey; starting `pnpm dev`
here risks writing to it). The same evidence DevTools would show is already captured by:

- **Diagnostics Probe C′** (`tests/diagnostics/hcg-source-coverage.integration.test.ts`):
  runs the real default (`per-area`) `analyze()` through a recording generation layer
  and asserts, for each of the 8 per-principle `generateObject` calls, that the
  research-context slot the prompt template injects is non-empty and traceable to
  specific documents — i.e. exactly what DevTools' per-call inspector would show.
- **The `hcgSelfAssessment.analyze` span**, within which two stats log lines fire:
  `RetrievalService.research()` logs `retrieval.research: candidates=… packed=…
  distinctDocs=… truncatedCandidates=…`, and `analyze.ts`'s Phase 0 logs `[hcg-analyze]
  Phase 0: …s | strategy=… | packed=…/… chunks | distinctDocs=… | truncatedCandidates=…
  | brief=… chars`. Together they're the structured version of what DevTools renders
  visually.

A one-time interactive confirmation in the browser is still worthwhile for the ticket
record and is deferred to whoever runs this next on a machine where `pnpm dev`'s Valkey
target is safe to use.
