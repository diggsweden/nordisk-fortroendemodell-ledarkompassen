# Analysis Generation Overhaul

> Redesign the analysis generation pipeline from a monolithic AIService method to a form-owned architecture with composable retrieval and generation primitives.

## Problem Statement

The current analysis generation system has several critical issues:

1. **Reliability** -- The single `generateAnalysisObject` call fails ~20% of the time due to Zod validation errors from the model producing invalid JSON against a 100+ field nested schema.
2. **No configurability** -- `analysisConfiguration` is required on every form, with no way to opt out or customize the pipeline. Retrieval strategy, schema decomposition, and generation order are all hardcoded.
3. **Poor retrieval quality** -- The RAG system uses naive single-query vector similarity search. The model has no awareness of what's in the knowledge base, chunks lack document context, and results are often redundant (heading sections, reference lists with whitespace).
4. **Rigid pipeline** -- No way to split report generation into sections, retry individual sections, or parallelize generation.
5. **Context bloat** -- All retrieved chunks are injected into the same context as the generation call, limiting research depth.

## Architecture Overview

Three layers replace the current monolithic `AIService.generateAnalysisObject`:

```
Framework Layer (shared primitives)
├── RetrievalService        -- Configurable search, browse, rerank, coverage
├── GenerationService       -- Structured output generation with retry
├── CitationService         -- Citation tracking and validation
└── createResearchAgent()   -- Prebuilt research subagent factory

Form Layer (per-form ownership)
└── analyze(input) => Effect<AnalysisResult>
    -- Each form composes framework primitives into its own pipeline
    -- Controls research strategy, schema decomposition, generation order
```

## Design Decisions

### Forms own their analysis pipeline

The `Form` type's `analysisConfiguration` becomes optional and shifts from declarative config to an imperative `analyze` function. The framework defines inputs and outputs; the form handles everything in between.

**Rationale:** Different forms have fundamentally different analysis needs. Some need deep multi-document research with parallel section generation. Others need a simple summary with no RAG. Encoding this variance as configuration options would create a leaky abstraction. Giving forms an Effect program lets them compose primitives freely.

### Subagent-based research

The framework provides a `createResearchAgent()` factory that uses AI SDK v6's `ToolLoopAgent` to explore the knowledge base agentic ally, returning a condensed brief to the generation step. However, the default AI Risk Assessment form does **not** use this path. It uses **direct retrieval**: 6 parallel semantic searches run up front, and the results are assembled into a research brief without an agentic loop.

**Rationale for direct retrieval:** `ToolLoopAgent` with Mistral took ~280 seconds for the research phase alone. Parallel semantic searches over known query dimensions complete in a few seconds and produce equally useful briefs for structured forms where the research questions are predictable. The `createResearchAgent()` factory remains available for forms that need deeper, open-ended exploration of an unfamiliar knowledge base.

### European AI services only

All AI services (LLM, embeddings, reranking) must use European providers. Mistral is the primary provider. Re-ranking uses Mistral's `mistral-rerank` endpoint when enabled.

### Single retrieval service, configurable per call

Chat and analysis share the same `RetrievalService` but pass different configurations. Chat uses lightweight settings (single query, no rerank). Analysis uses heavier settings (multi-query, rerank, coverage enforcement). This avoids duplicating retrieval infrastructure.

## Detailed Design

### 1. RetrievalService

A new Effect service wrapping `FormKnowledgeService` with higher-level retrieval strategies.

#### Indexing improvements (ingest time)

**Contextual chunking:** Each chunk gets its markdown heading hierarchy prepended before embedding. This is a preprocessing step in `FormKnowledgeService.addFileChunks`.

Before:
```
"The timeout is 30 seconds and must be configured..."
```

After:
```
"[EU AI Act > Article 9 > Risk Management > Monitoring] The timeout is 30 seconds..."
```

This is the single highest-impact retrieval quality improvement. It gives the embedding model document-level context for each chunk, dramatically improving semantic matching.

#### Service interface

```typescript
type RetrievalConfig = {
  maxResults?: number;                    // Default 5
  rerank?: boolean;                       // Use Mistral rerank (default false)
  coverage?: 'none' | 'best-effort';     // Ensure all source docs represented
  minRelevance?: number;                  // Override default 0.3 threshold
};

interface RetrievalService {
  // Semantic search with optional rerank + coverage enforcement
  search(
    query: string,
    collection: string,
    config?: RetrievalConfig
  ): Effect<SearchResult>;

  // List all documents in a collection (titles, filenames, metadata)
  listDocuments(collection: string): Effect<DocumentInfo[]>;

  // Search within a specific source document
  searchByDocument(
    query: string,
    collection: string,
    filename: string
  ): Effect<SearchResult>;

  // Get document structure (headings/sections) for a specific file
  getDocumentOutline(
    collection: string,
    filename: string
  ): Effect<DocumentOutline>;
}
```

#### Coverage-aware retrieval

When `coverage: 'best-effort'` is set:

1. Run standard top-k semantic search.
2. Check which source documents are missing from results.
3. For each missing document, run a filtered query (`where: { filename }`) with the original query.
4. Include the best match from each missing document if it meets `minRelevance`.

#### Re-ranking (optional, Mistral only)

When `rerank: true`:

1. Over-retrieve (e.g., top-20 from ChromaDB).
2. Call Mistral's `mistral-rerank` endpoint with query + candidates.
3. Return top-k by rerank score.

#### Agentic browsing tools

`listDocuments`, `searchByDocument`, and `getDocumentOutline` enable the research subagent to deliberately navigate the knowledge base rather than firing blind semantic queries. These are exposed as AI SDK tools to the research agent.

### 2. GenerationService

A focused service for structured output generation, extracted from `AIService`.

```typescript
interface GenerationService {
  // Single-shot structured output
  generateObject<T>(params: {
    schema: z.ZodType<T>;
    prompt: string;
    system?: string;
    temperature?: number;
    maxTokens?: number;
  }): Effect<T, AIError>;

  // Tool-calling text generation (for agents)
  generateText(params: {
    prompt: string;
    system?: string;
    tools?: ToolSet;
    activeTools?: string[];
    stopWhen?: StopCondition;
    prepareStep?: PrepareStepFn;
    temperature?: number;
    maxTokens?: number;
  }): Effect<GenerateTextResult, AIError>;
}
```

Both methods include:
- Provider-aware options (Mistral structured outputs, parallel tool calls, etc.)
- Retry with exponential backoff for transient/retryable errors
- Effect spans for observability

This replaces the generation logic currently embedded in `AIService.generateAnalysisObject`. The `AIService` retains its chat-related methods (`streamText`).

### 3. CitationService

Extracted from the current inline citation collection logic.

```typescript
interface CitationService {
  // Collect source documents from tool results across agent steps
  collectSources(steps: StepResult[]): SourceDocument[];

  // Validate that citation indexes in a report reference real sources
  validateCitations(report: unknown, sources: SourceDocument[]): CitationValidationResult;
}
```

### 4. Prebuilt Research Subagent

A factory function that creates a ready-to-use research subagent using AI SDK v6's `ToolLoopAgent`.

```typescript
type ResearchAgentConfig = {
  collection: string;
  locale: string;
  systemPrompt?: string;       // Override research instructions
  retrieval?: RetrievalConfig; // rerank, coverage, etc.
  maxSteps?: number;           // Default 10
};

type ResearchResult = {
  brief: string;               // Condensed research findings
  sources: SourceDocument[];   // All retrieved sources with indexes
};

function createResearchAgent(
  config: ResearchAgentConfig
): Effect<ResearchResult, AnalysisError, RetrievalService>;
```

The research subagent:

1. Receives a system prompt instructing it to research the knowledge base thoroughly.
2. Has access to all `RetrievalService` methods as AI SDK tools (`listDocuments`, `semanticSearch`, `searchByDocument`, `getDocumentOutline`).
3. Plans its own research strategy -- browsing the document list, searching by topic, drilling into specific documents.
4. Returns a condensed research brief via `toModelOutput` (the generation agent never sees raw chunks).
5. Tracks all retrieved `SourceDocument[]` for citation purposes.

Forms that want custom research (different tools, multi-collection, external APIs) write their own agent instead of using this factory.

> **Note:** The default AI Risk Assessment form does not use `createResearchAgent()`. It runs 6 parallel semantic searches directly (direct retrieval) and assembles the brief in the `analyze` function itself. `ToolLoopAgent` + Mistral took ~280 seconds for research alone, which was unacceptable. Direct retrieval is fast (~few seconds) and sufficient when the research dimensions are known in advance. Use `createResearchAgent()` for forms where the research strategy must be discovered dynamically.

### 5. Form-Owned `analyze` Function

#### Updated types

```typescript
// AnalysisConfiguration becomes optional on Form
type Form<TSchema> = {
  id: string;
  slugs: Partial<Record<SupportedLocale, string>>;
  nameKey: string;
  schema: TSchema;
  aiConfiguration: AIConfiguration;
  analysisConfiguration?: AnalysisConfigurationBase;
  messages: Partial<Record<SupportedLocale, MessageLoader>>;
  // ...
};

// Base type for registry (erased generics)
type AnalysisConfigurationBase = {
  analyze: (input: AnalysisInput) => Effect<
    AnalysisResult<unknown>,
    AnalysisError,
    AnalysisDeps
  >;
  ReportComponent: React.ComponentType<{
    report: any;
    locale?: string;
    sources: SourceDocument[];
    createdAt: string;
  }>;
};

// Type-safe version for defineForm()
type AnalysisConfiguration<TReport> = {
  analyze: (input: AnalysisInput) => Effect<
    AnalysisResult<TReport>,
    AnalysisError,
    AnalysisDeps
  >;
  ReportComponent: React.ComponentType<{
    report: TReport;
    locale: string;
    sources: SourceDocument[];
    createdAt: string;
  }>;
};

type AnalysisInput = {
  formData: Record<string, FieldValue>;
  prompt: string;
  locale: string;
  knowledgeCollection: string;
};

type AnalysisResult<T> = {
  report: T;
  sources: SourceDocument[];
};

type AnalysisDeps = RetrievalService | GenerationService | CitationService;
```

#### Example: AI Risk Assessment form pipeline (actual 3-phase architecture)

```typescript
// src/forms/ai-risk-assessment/analyze.ts
export const analyze = (input: AnalysisInput) =>
  Effect.gen(function* () {
    // Phase 0: Direct retrieval (6 parallel searches) + area planning (parallel)
    // No ToolLoopAgent — search dimensions are known upfront.
    const [retrievalResults, areaPlanning] = yield* Effect.all([
      Effect.all([
        retrieval.search("EU AI Act risk classification prohibited practices", collection),
        retrieval.search("GDPR data protection requirements AI systems", collection),
        retrieval.search("AI transparency explainability requirements", collection),
        retrieval.search("high-risk AI system conformity assessment obligations", collection),
        retrieval.search("AI system human oversight requirements", collection),
        retrieval.search("technical documentation requirements AI Act", collection),
      ], { concurrency: 6 }),
      generateText({ prompt: buildAreaPlanningPrompt(input) }), // which compliance areas apply
    ], { concurrency: "unbounded" });

    const { brief, sources } = assembleResearchBrief(retrievalResults);
    const areas = parseAreaPlanning(areaPlanning);

    // Phase 1: All content generation — unbounded parallel (~15 calls)
    // Per-area compliance, risks, regulatory mapping, metadata, considerations,
    // and all 4 roadmap timeframes are generated simultaneously.
    const [complianceAreas, risks, regulatory, metadata, considerations, roadmap] =
      yield* Effect.all([
        Effect.all(areas.map(area =>
          generateObject({ schema: complianceAreaSchema, prompt: buildAreaPrompt(area, input, brief) })
        ), { concurrency: "unbounded" }),
        generateObject({ schema: riskSchema, prompt: buildRisksPrompt(input, brief) }),
        generateObject({ schema: regulatorySchema, prompt: buildRegulatoryPrompt(input, brief) }),
        generateObject({ schema: metadataSchema, prompt: buildMetadataPrompt(input, brief) }),
        generateObject({ schema: considerationsSchema, prompt: buildConsiderationsPrompt(input, brief) }),
        Effect.all([
          generateObject({ schema: roadmapPhaseSchema, prompt: buildRoadmapPrompt("immediate", input, brief) }),
          generateObject({ schema: roadmapPhaseSchema, prompt: buildRoadmapPrompt("short_term", input, brief) }),
          generateObject({ schema: roadmapPhaseSchema, prompt: buildRoadmapPrompt("medium_term", input, brief) }),
          generateObject({ schema: roadmapPhaseSchema, prompt: buildRoadmapPrompt("long_term", input, brief) }),
        ], { concurrency: "unbounded" }),
      ], { concurrency: "unbounded" });

    // Phase 2: Executive summary — uses actual Phase 1 results as context
    const executiveSummary = yield* generateObject({
      schema: executiveSummarySchema,
      prompt: buildExecutiveSummaryPrompt(input, brief, {
        complianceAreas, risks, regulatory, roadmap,
      }),
    });

    return {
      report: { executiveSummary, complianceAreas, risks, regulatory, metadata, considerations, roadmap },
      sources,
    };
  });
```

### 6. Changes to `actions.ts`

```typescript
// Before:
const { output: report, sources } = yield* aiService.generateAnalysisObject({
  schema: form.analysisConfiguration.reportSchema,
  prompt,
  temperature: form.analysisConfiguration.temperature,
  activeTools: form.analysisConfiguration.tools,
  context: { knowledgeCollection, locale },
});

// After:
if (!form.analysisConfiguration) {
  return yield* new NotFoundError({ resource: "AnalysisConfiguration", id: formId });
}
const { report, sources } = yield* form.analysisConfiguration.analyze({
  formData: data,
  prompt,
  locale,
  knowledgeCollection: getKnowledgeCollection(formId),
});
```

### 7. Inline Citations

Citations use a lightweight notation rather than a structured schema approach.

**How it works:**

1. **Research brief includes source indexes.** Each source in the brief is prefixed with its index: `[§0 - Title]: content`. The model sees which index corresponds to which source before it generates any text.

2. **Prompts instruct inline citation.** Generation prompts tell the model to cite sources using `[§N]` notation inline in prose fields (e.g. `"...must register with a notified body [§2]..."`). No citation schema fields are added to the output schemas.

3. **Post-generation regex extracts references.** After each `generateObject` call, a regex scans the output for `[§N]` patterns, extracts the cited indexes, and builds the reference list for that section. Only cited sources appear in the reference list.

4. **Light schemas.** Output schemas contain no citation-specific fields (no `citationIndexes`, no `references` arrays). This keeps schemas small, reduces token usage, and avoids structured output failures caused by the model producing incorrect citation schema entries.

**Why not structured citations?** The earlier approach added citation fields (`citationIndexes: number[]`) to every schema object. This increased schema complexity, caused frequent validation failures where the model omitted or misnumbered citation arrays, and didn't provide any advantage over regex extraction since the numbers still had to be cross-referenced against a source list.

## What Gets Removed

| Current | After |
|---------|-------|
| `AIService.generateAnalysisObject` | Removed. Replaced by form-owned `analyze` + `GenerationService` |
| `AnalysisToolRegistry` | Removed. Retrieval tools live in `RetrievalService` |
| `AnalysisConfigurationBase.tools` | Removed. Forms control their own tools |
| `AnalysisConfigurationBase.systemPrompt` | Removed. Forms handle their own prompting |
| `AnalysisConfigurationBase.temperature/maxTokens` | Removed. Forms pass to `GenerationService` |
| `GenerateAnalysisParams` type | Removed |

## What Gets Added

| New | Purpose |
|-----|---------|
| `RetrievalService` | Configurable retrieval with rerank, coverage, browsing |
| `GenerationService` | Structured output generation with retry |
| `CitationService` | Citation collection and validation |
| `createResearchAgent()` | Prebuilt research subagent factory (optional; not used by default pipeline) |
| Contextual chunking in ingestion | Heading hierarchy prepended to chunks |
| Inline `[§N]` citations | Lightweight citation notation extracted via regex post-generation; replaces structured citation schema fields |
| Light output schemas | No citation fields in schemas — smaller, faster, fewer validation failures |

## What Stays the Same

| Unchanged | Reason |
|-----------|--------|
| `FormKnowledgeService` (core) | Still handles ingestion and low-level ChromaDB queries |
| `AnalysisStorageService` | Storage/retrieval of results unchanged |
| `ReportComponent` pattern | Forms still provide their own React component |
| `actions.ts` error handling | Same `catchTags` pattern, same error types |
| Chat-related `AIService` methods | `streamText` for chat is unaffected |

## Error Handling

Error types remain Effect-based. The form's `analyze` function can fail with:

```typescript
type AnalysisError =
  | AIError
  | ChromaQueryError
  | ChromaConnectionError
  | CitationValidationError;
```

Retry logic splits into two levels:

- **GenerationService** retries individual generation calls (transient failures, exponential backoff).
- **Form's `analyze` function** can implement section-level retry (retry a failed section without restarting the entire pipeline).

## Testing Strategy

The testing approach prioritizes E2E/smoke tests that validate real functionality over mocked unit tests. These tests serve as both development validation and deploy pipeline safety nets.

### Integration tests (Vitest, real services)

These tests hit real AI and ChromaDB services. They use the existing `describe.skip` pattern when API keys are missing, so they run in CI with secrets but are skipped locally without them.

**RetrievalService integration tests** (`RetrievalService.integration.test.ts`):

- **Contextual chunking produces retrievable chunks** -- Ingest a small test document with headings, verify that chunks contain the heading hierarchy prefix, verify search by heading-level concepts returns relevant chunks.
- **Coverage-aware retrieval returns results from all sources** -- Ingest 3 small test documents into a test collection. Search with `coverage: 'best-effort'`. Assert that results include at least one chunk from each document.
- **Re-ranking reorders results** -- Search with `rerank: false`, then `rerank: true`. Verify the reranked results have different ordering (or at minimum, that the Mistral rerank API was called and returned without error).
- **`searchByDocument` filters correctly** -- Ingest 2 documents, search within one by filename. Assert all results come from that document only.
- **`listDocuments` returns all ingested sources** -- Ingest known documents, call `listDocuments`, verify all titles/filenames present.

**GenerationService integration tests** (`GenerationService.integration.test.ts`):

- **`generateObject` produces valid structured output** -- Use a small test schema (~10 fields). Call `generateObject` with a clear prompt. Assert the result parses against the schema.
- **`generateObject` retries on transient failure** -- Mock the provider to fail once with a retryable error, then succeed. Assert the result is returned (not the error).
- **`generateText` with tools executes tool calls** -- Provide a simple test tool, verify the model calls it and the result includes tool results.

**Research subagent integration test** (`createResearchAgent.integration.test.ts`):

- **Subagent produces research brief with sources** -- Ingest a small test knowledge base (2-3 short markdown files). Run `createResearchAgent` with the test collection. Assert the result has a non-empty `brief` string and `sources` array with valid `SourceDocument` entries. This is the critical smoke test -- if this passes, the full research pipeline works.

### E2E smoke test (Vitest, full pipeline)

**Full analysis pipeline test** (`analyze-pipeline.integration.test.ts`):

- **AI Risk Assessment form produces a valid report** -- Provide realistic test form data. Run the form's `analyze` function with real services (Mistral + ChromaDB). Assert the result has a valid `report` matching `analysisReportSchema` and non-empty `sources`. This is the top-level smoke test that validates the entire chain: research subagent -> section generation -> citation validation -> merge.
- **Form without analysisConfiguration is handled** -- Verify that `actions.ts` returns `NOT_FOUND_ERROR` when a form has no `analysisConfiguration`.

### What we do NOT test

- **No mocking of AI responses** -- Mocked LLM responses test our mocks, not our prompts or schemas. The integration tests hit real models.
- **No unit tests for internal pipeline wiring** -- The `analyze` function's internal decomposition (which sections are parallel vs sequential) is an implementation detail. The E2E test validates the output.
- **No unit tests for RetrievalService config parsing** -- TypeScript types handle this at compile time.
- **No snapshot tests for report content** -- LLM output is non-deterministic. We validate structure (schema compliance), not content.

### CI integration

Integration tests that require API keys run in CI with secrets configured. They are tagged and can be run separately:

```json
"test:integration": "vitest run --testPathPattern='.integration.test.'"
```

The full pipeline smoke test is the deploy gate -- if it fails, the analysis system is broken.

## Dependencies

No new external frameworks. All new capabilities use:

- **AI SDK v6** -- `generateText` with `Output.object()` for all structured generation; `ToolLoopAgent` is available via `createResearchAgent()` but **not used by the default AI Risk Assessment pipeline**
- **Effect** -- Service composition, error handling, concurrency (`Effect.all` with `concurrency: "unbounded"` for parallel generation phases)
- **Mistral** -- Primary LLM provider; `mistral-rerank` for re-ranking (optional, EU-compliant)
- **ChromaDB** -- Metadata filtering for coverage-aware retrieval and per-document search

The default analysis pipeline's primary dependencies are `generateText` / `Output.object` from the AI SDK and `Effect.all` for parallelism — no agentic loop framework required.
