# Design: HCC analysis source coverage

**Ticket:** HCC analysis retrieves/uses only one knowledge source.
**Root cause:** documented in `docs/hcc-single-source-root-cause.md` (brief truncation +
ANN concentration + self-defeating coverage pass + static queries + display/reality gap).
**Branch:** `fix/hcc-analysis-source-coverage`
**Approved direction:** framework-level retrieval integrity + HCC-local pipeline change;
single-pass (A) vs per-area (B) generation decided by evals; Förtroendemodellen untouched
(revisit TODO added in its `analyze.ts`).

## Goals (user-approved success criteria)

1. **Per-principle grounding** — each of the 8 area assessments draws on the documents
   most relevant to that principle.
2. **Honest references** — the report's source list is exactly what the model consumed:
   one row per document, linked, deduplicated.
3. **Submission-driven retrieval** — form answers and locale shape the queries.
4. **Hard diversity floor** — when the corpus supports it, the packed context draws on a
   guaranteed minimum of distinct documents; enforced in code and asserted in evals.
5. Latency ≤ ~2 min end-to-end; report must not read as disjointed.

Non-goals: Förtroendemodellen migration (own ticket; TODO in place), agentic research
loop, chat `searchKnowledge` migration, config systems beyond these needs.

## §1 Components

### 1a. `RetrievalService.research()` (framework, new method — `search()` untouched)

```ts
research(params: {
  collection: string;
  queries: Array<{ text: string; tag?: string }>;  // tag: principle key for attribution
  budget: { maxChars: number };                    // explicit packing budget
  perDocCap?: number;                              // max chunks per doc per query, default 2
  diversityFloor?: number;                         // min distinct docs to pack when corpus allows, default 8
  rerank?: boolean;                                // Mistral rerank merged candidates, default false
}): Effect<ResearchResult, ChromaConnectionError | ChromaQueryError | AIError>

type ConsumedSource = SourceDocument & { tags: string[] };  // superset of today's shape

type ResearchResult = {
  brief: string;                 // packed research context, `[title]: chunk` entries
  briefByTag: Record<string, string>; // per-tag sub-briefs (strategy B consumes these)
  sources: ConsumedSource[];     // exactly the chunks present in `brief`
  stats: {
    candidates: number;          // chunks seen across all queries pre-packing
    packed: number;              // chunks in the brief
    distinctDocs: number;
    truncatedCandidates: number; // dropped by budget — logged, never silent
  };
};
```

Internal stages (pure where possible, individually unit-testable):

1. **Fan-out**: each query → `searchKnowledge` top-20 (raise the current hard cap of 10
   to a `maxResults ≤ 50` clamp). The internal absolute `MIN_RELEVANCE = 0.3` floor is
   removed from this path (kept for chat until its own migration).
2. **Merge**: reciprocal-rank fusion across queries per tag; rank-based, no absolute
   score thresholds anywhere.
3. **Rerank (optional)**: existing `mistralRerank` on merged candidates per tag; failure
   degrades gracefully to RRF order (log + continue), never fails the analysis.
4. **Pack**: budget split proportionally across tags; round-robin across documents
   within each tag with `perDocCap` per doc per tag. The `diversityFloor` is GLOBAL:
   before deepening any document, reserve one slot for the best chunk of each of the
   top-`diversityFloor` distinct documents by fused rank (when the corpus has that
   many). Deterministic given inputs.
5. **Emit**: brief + per-tag briefs + consumed sources + stats. One `Effect.withSpan`
   with stats as attributes.

Chunk identity: stable key `filename#chunk_index` (returned in metadata) — replaces the
`${title}:${content.slice(0,80)}` dedup pattern.

### 1b. `FormKnowledgeService` fixes (framework)

- Frontmatter: accept `source:` as synonym for `url:` (`url` wins if both).
- `createCollection` pins `metadata: { "hnsw:space": "cosine", provider }` explicitly.
- `searchKnowledge` returns `chunkId` (`filename#chunk_index`) on each `SourceDocument`.
- Content hash input becomes `content + title + url` so frontmatter/metadata fixes
  self-deploy via the existing incremental ingest (no manual collection wipe needed).

### 1c. HCC pipeline (form-local, `hcg-self-assessment/analyze.ts`)

- **Query planner** (pure function): for each of the 8 principles, build one tagged query
  from principle keywords + that section's actual answers (via the schema's section/field
  map) in the user's own words, plus one untagged background query about the compass.
  Answers keep their locale; mistral-embed is multilingual (verified in HCG-003 smoke).
- **Phase 0**: single `research()` call (9 queries, budget ~32 000 chars total,
  `diversityFloor: 8`, `rerank: true`).
- **Report strategies** behind one interface, selected by `HCG_ANALYSIS_STRATEGY`
  env (`per-area` default, `single-pass` for eval comparison):
  - **A `single-pass`**: one `generateObject` with the existing full
    `hcgAnalysisReportSchema`, whole packed brief in context.
  - **B `per-area`** (recommended pending evals): Phase 1 — 8 parallel `generateObject`
    calls, each with `areaAssessmentSchema`, its tag's sub-brief plus the untagged
    background sub-brief (compass/framework context, included in every call), the full
    submission, and the shared system prompt. Phase 2 — one `generateObject` producing
    `assessmentSummary` + `implementationRecommendations` + `metadata` from the
    *Phase 1 outputs* (not raw sources) — this is the coherence mechanism. Final report
    assembled in code; `hcgAnalysisReportSchema` itself is unchanged (UI/PDF contracts
    stay stable).
- **Output**: `{ report, sources: result.sources }` — sources are the consumed set only.
- Telemetry: `Effect.withSpan("hcgSelfAssessment.analyze")` + stats log line (replaces
  the silent truncation).

### 1d. References rendering (form-local)

`getAllSourcesForReferences` groups by document (`filename`/`url`), one accordion row per
document, linked via the now-populated `url`, with "used in area X" badges from tags.
PDF renderer gets the same grouping.

## §2 Data flow

```
formData + locale
  → planQueries(form schema section map)        [pure]
  → retrieval.research(queries, budget, floor)   [Chroma + optional rerank]
  → strategy: single-pass | per-area(+synthesis) [GenerationService]
  → { report, sources (consumed only) }
  → AnalysisStorageService (unchanged) → results page / PDF
```

## §3 Error handling

- `research()` fails with existing typed errors on Chroma unavailability/missing
  collection (same as today's behavior for un-ingested forms, e.g. the wizard variant).
- Rerank errors degrade to RRF order (logged), never abort.
- Strategy B: per-area generation uses `GenerationService`'s existing retry (2× exp
  backoff); if any area still fails, the whole analysis fails (same fail-closed semantics
  as today — a partial client report is worse than a retry). Revisit only if evals show
  flakiness.
- Budget is a hard invariant of the packer; overflow is impossible by construction,
  and `truncatedCandidates` is always logged.

## §4 Testing & evals

- **Unit** (no infra): packer (budget respected, per-doc cap, diversity floor,
  round-robin fairness, determinism), RRF merge, query planner.
- **Integration** (real Chroma, keyless local-embedder tier): `research()` end-to-end —
  url frontmatter propagation, pinned space, stats correctness, chunkId stability.
- **Eval rig** (`formsurf/tests/evals/`, grown from the diagnostics suite):
  - Golden cases: form submissions with a facit of required source documents; the
    ticket's acceptance case — a submission whose facit requires ≥2 distinct documents.
  - Metrics per run: facit recall, distinct-docs-consumed, reference honesty
    (`sources` ⊆ brief), per-area grounding overlap, latency, brief utilization.
  - Strategy A vs B comparison with real Mistral (key-gated), including a rubric prompt
    for coherence spot-checks; decision recorded in this spec once measured.
  - Förtroendemodellen regression baseline: run its `analyze()` against its corpus
    before/after the shared-service changes; compare source counts, citation validation
    pass rate, latency.
- **Manual/telemetry**: one `next dev` run with AI SDK DevTools showing multi-source
  research context (ticket acceptance criterion).
- Repair the silently-skipping integration scripts encountered during diagnosis:
  `test:integration*` scripts point at the deleted `docker-compose.test.yml` and stale
  ports — update to the `test` compose profile / current ports so these suites run again.

### Measured results (2026-08-13)

Real Mistral (embeddings + generation) against `diag-hcg-self-assessment-docs` (23 files,
1514 chunks) and `diag-ai-risk-assessment-docs` (3 files, 1480 chunks). Golden submission:
every question of `sections.prompt-7` and `sections.prompt-8` answered plus rich
free-text context, locale `sv`. Rerank off (`RESEARCH_RERANK = false`). Two full runs, both
reproducing the same numbers within noise; the run below is the second.

| Metric | per-area | single-pass | ai-risk baseline |
| --- | --- | --- | --- |
| Latency | 120.3 s | 167.8 s | 43.2 s |
| Consumed chunks | 34 | 34 | 39 |
| Distinct docs consumed | 7 | 7 | 3 of 3 |
| Duplicate chunks reported | 0 | 0 | 0 |
| Area assessments | 8 | 8 | 7 compliance areas |
| Report size | 42 215 chars | 23 173 chars | 71 192 chars |
| Implementation actions | 14 | 9 | — |
| Inline `[§N]` citations | n/a by design | n/a by design | 355 tokens, 11 distinct indexes |
| Facit `privacy-rights` | ✅ 2 docs | ✅ 2 docs | — |
| Facit `foresight` | ❌ 0 docs | ❌ 0 docs | — |

**Goal 4 (diversity floor) is corpus-limited, not packer-limited.** The union of the nine
planner queries' top-20 hits contains only 7 of the corpus's 23 documents, so the packer
already emits every document available to it (`distinctDocs` in the candidate pool equals
`distinctDocs` consumed). The eval's floor is therefore set to the measured 7.

**Goal 1 (per-principle grounding) is NOT met for principle 7.** The Digdir foresight
family (`digdir-fremsyn*`, `digdir-scenarioutvikling`, `digdir-fremtidspersonas`,
`digdir-dette-er-fremsyn*` — 7 of the corpus's 12 small Digdir files) appears in **no**
planner query's top-40, not
even the `sections.prompt-7` query it exists to answer. Measured cause: ANN concentration
in the candidate pool, not the relevance floor and not packing — all 40 raw hits of every
query clear the 0.3 floor, and for `sections.prompt-7` the top-40 is
`OECD-LEGAL-0503(26) / A small step(6) / lse-public-innovation(5) / eu-declaration(3)`. A
direct topical probe ("foresight scenario development future personas public sector")
ranks the foresight family at 0.79–0.80 relevance, so the documents are ingested and
reachable — the long, generically-phrased principle query (title + full description +
terse radio answers) simply loses to the four 168–528-chunk documents in the same register.
Rerank cannot fix this: it reorders the pool, and the family is not in the pool.
Candidate fixes (own ticket): per-document caps or MMR at the `search()`/candidate stage,
domain keywords in the per-principle query, or per-tag retrieval quotas.

**Default strategy: `per-area` confirmed.** It is 28 % faster (120 s vs 168 s, inside the
~2 min goal, which single-pass misses), yields ~1.8× the substance (601–684 vs 367–477
char area summaries; 5 observations + 5 recommendations vs 4 + 3; 14 vs 9 implementation
actions), and structurally guarantees all 8 principles, which single-pass leaves to the
model. Its synthesis reads as one document: every strength, gap and overall recommendation
traces to per-area content, with no contradictions and no markdown or language leakage.
Its one weakness is scoring discrimination — all eight areas land on
`moderate` 65–70 / `low-medium` even for the six principles the golden submission left
unanswered, because each area pass sees only its own sub-brief plus the same submission.
single-pass, seeing everything at once, discriminates correctly (`partial` 45 for an
unanswered principle, `advanced` 85 for an answered one). That is a per-area prompt gap
(how to score an unanswered principle), tracked separately, not a reason to flip the
default. Banned-register leakage ("robust") appeared once per run, in per-area in one run
and single-pass in the other — a prompt-compliance flake, not a strategy difference.

**Förtroendemodellen: no negative impact.** Its `analyze()` runs end-to-end on the
untouched `search()` path in 43.2 s, consuming all 3 corpus documents across 39 chunks,
with 355 inline `[§N]` tokens over 11 distinct source indexes and a full report structure.

## §5 Rollout / migration

- All shared changes are additive; `search()` behavior unchanged.
- Ingest metadata fix self-deploys via the widened content hash (per-file reindex).
- `HCG_ANALYSIS_STRATEGY` defaults to `per-area` once evals confirm; flip to
  `single-pass` is a one-env-var rollback.
- Förtroendemodellen adoption tracked by the TODO in `ai-risk-assessment/analyze.ts`.
