# Analysis Generation Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the monolithic `AIService.generateAnalysisObject` with a form-owned architecture using composable RetrievalService, GenerationService, CitationService, and a prebuilt research agent factory.

**Architecture:** Three new Effect services provide primitives (retrieval, generation, citation tracking). Forms define an `analyze` Effect program that composes these primitives. A prebuilt `createResearchAgent` factory wraps AI SDK v6's `ToolLoopAgent` for knowledge base exploration with fresh context.

**Tech Stack:** Vercel AI SDK v6.0.72 (`ToolLoopAgent`, `Output.object`, `generateText`, `rerank`), Effect-TS v3.19, ChromaDB v3.2, Zod v4, Mistral (LLM + rerank via raw API)

---

## File Map

### New files

| File | Responsibility |
|------|---------------|
| `src/lib/effect/services/RetrievalService.ts` | Configurable retrieval: search, rerank, coverage, browse |
| `src/lib/effect/services/GenerationService.ts` | Structured output + text generation with retry |
| `src/lib/effect/services/CitationService.ts` | Citation collection and validation |
| `src/lib/effect/services/analysis-types.ts` | Shared types: `AnalysisInput`, `AnalysisResult`, `RetrievalConfig`, `ResearchResult`, etc. |
| `src/lib/ai/agents/research-agent.ts` | `createResearchAgent` factory using `ToolLoopAgent` |
| `src/lib/ai/agents/research-tools.ts` | AI SDK tool definitions wrapping RetrievalService methods |
| `src/forms/ai-risk-assessment/analyze.ts` | Form-owned analysis pipeline |
| `src/forms/ai-risk-assessment/section-schemas.ts` | Report schema split into section-level sub-schemas |
| `src/forms/ai-risk-assessment/section-prompts.ts` | Section-specific prompt builders |
| `src/lib/effect/services/RetrievalService.integration.test.ts` | Integration tests for retrieval |
| `src/lib/effect/services/GenerationService.integration.test.ts` | Integration tests for generation |
| `src/lib/ai/agents/research-agent.integration.test.ts` | Integration test for research subagent |
| `src/forms/ai-risk-assessment/analyze.integration.test.ts` | Full pipeline smoke test |

### Modified files

| File | Change |
|------|--------|
| `src/lib/effect/errors.ts` | Add `CitationValidationError` |
| `src/lib/effect/services/FormKnowledgeService.ts` | Add contextual chunking (heading hierarchy prepend), add `listDocuments` and `getDocumentOutline` methods |
| `src/lib/effect/services/index.ts` | Add RetrievalService, GenerationService, CitationService to AppLayer |
| `src/lib/effect/services/AIService.ts` | Remove `generateAnalysisObject`, remove AnalysisToolRegistry dependency |
| `src/lib/effect/services/types.ts` | Remove `GenerateAnalysisParams`, `GenerateAnalysisResult` |
| `src/forms/types.ts` | Make `analysisConfiguration` optional, replace config properties with `analyze` function |
| `src/forms/ai-risk-assessment/form.ts` | Wire new `analyze` function, remove old config properties |
| `src/app/[locale]/form/[formSlug]/actions.ts` | Replace `aiService.generateAnalysisObject()` with `form.analysisConfiguration.analyze()` |
| `src/lib/effect/services/FormService.ts` | Update `buildAnalysisPrompt` to work without `config.systemPrompt` |

### Deleted files

| File | Reason |
|------|--------|
| `src/lib/effect/services/AnalysisToolRegistry.ts` | Replaced by RetrievalService + research-tools.ts |

---

## Task 1: Add CitationValidationError

**Files:**
- Modify: `formsurf/src/lib/effect/errors.ts:112-183`

- [ ] **Step 1: Add CitationValidationError class**

In `formsurf/src/lib/effect/errors.ts`, add after the `IngestionError` class (line 117) and before the Storage Errors section (line 125):

```typescript
export class CitationValidationError extends Data.TaggedError(
  "CitationValidationError",
)<{
  readonly message: string;
  readonly invalidIndexes: readonly number[];
}> {}
```

- [ ] **Step 2: Add to AppError union**

In the same file, add `CitationValidationError` to the `AppError` union type (line 168):

```typescript
export type AppError =
  | ValidationError
  | SchemaError
  | AIError
  | RateLimitError
  | GuardrailError
  | MistralModerationError
  | NotFoundError
  | ConfigurationError
  | FormSubmissionError
  | ChromaConnectionError
  | ChromaQueryError
  | ChromaIngestError
  | CitationValidationError
  | StorageError
  | ContextBudgetError
  | MessageTamperingError;
```

- [ ] **Step 3: Verify typecheck passes**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No new errors

- [ ] **Step 4: Commit**

```bash
git add formsurf/src/lib/effect/errors.ts
git commit -m "feat(analysis): add CitationValidationError type"
```

---

## Task 2: Add shared analysis types

**Files:**
- Create: `formsurf/src/lib/effect/services/analysis-types.ts`

- [ ] **Step 1: Create the types file**

Create `formsurf/src/lib/effect/services/analysis-types.ts`:

```typescript
/**
 * Shared types for the analysis pipeline.
 *
 * Used by RetrievalService, GenerationService, CitationService,
 * research agents, and form-owned analyze functions.
 */
import "server-only";

import type { Effect } from "effect";
import type { z } from "zod";
import type { FieldValue } from "@/forms/types";
import type {
  AIError,
  ChromaConnectionError,
  ChromaQueryError,
  CitationValidationError,
} from "../errors";
import type { SourceDocument } from "./FormKnowledgeService";

// =============================================================================
// Retrieval Types
// =============================================================================

/**
 * Configuration for retrieval operations.
 * Passed per-call to RetrievalService methods.
 */
export type RetrievalConfig = {
  /** Maximum results to return. Default 5. */
  readonly maxResults?: number;
  /** Enable Mistral rerank post-retrieval. Default false. */
  readonly rerank?: boolean;
  /** Ensure all source documents are represented. Default 'none'. */
  readonly coverage?: "none" | "best-effort";
  /** Minimum relevance score threshold. Default 0.3. */
  readonly minRelevance?: number;
};

/**
 * Metadata for a document in the knowledge base.
 */
export type DocumentInfo = {
  readonly filename: string;
  readonly title: string;
  readonly url: string | null;
  readonly chunkCount: number;
};

/**
 * A heading entry in a document outline.
 */
export type OutlineEntry = {
  readonly level: number;
  readonly text: string;
};

/**
 * Structure of a document's headings.
 */
export type DocumentOutline = {
  readonly filename: string;
  readonly title: string;
  readonly headings: readonly OutlineEntry[];
};

// =============================================================================
// Analysis Pipeline Types
// =============================================================================

/**
 * Input provided to a form's analyze function.
 */
export type AnalysisInput = {
  /** Validated form submission data */
  readonly formData: Record<string, FieldValue>;
  /** Pre-built analysis prompt with formatted form data */
  readonly prompt: string;
  /** Current locale */
  readonly locale: string;
  /** ChromaDB collection name for this form's knowledge base */
  readonly knowledgeCollection: string;
};

/**
 * Output from a form's analyze function.
 */
export type AnalysisResult<T> = {
  readonly report: T;
  readonly sources: readonly SourceDocument[];
};

/**
 * Union of errors that an analyze function can produce.
 */
export type AnalysisError =
  | AIError
  | ChromaQueryError
  | ChromaConnectionError
  | CitationValidationError;

// =============================================================================
// Research Agent Types
// =============================================================================

/**
 * Configuration for the prebuilt research agent.
 */
export type ResearchAgentConfig = {
  /** ChromaDB collection to search */
  readonly collection: string;
  /** Locale for language-specific content */
  readonly locale: string;
  /** Override the default research system prompt */
  readonly systemPrompt?: string;
  /** Retrieval config for searches */
  readonly retrieval?: RetrievalConfig;
  /** Maximum agent steps. Default 10. */
  readonly maxSteps?: number;
};

/**
 * Result from the research agent.
 */
export type ResearchResult = {
  /** Condensed research findings */
  readonly brief: string;
  /** All retrieved source documents with citation indexes */
  readonly sources: readonly SourceDocument[];
};

// =============================================================================
// Generation Types
// =============================================================================

/**
 * Parameters for generating a structured object.
 */
export type GenerateObjectParams<T> = {
  readonly schema: z.ZodType<T>;
  readonly prompt: string;
  readonly system?: string;
  readonly temperature?: number;
  readonly maxTokens?: number;
};

/**
 * Parameters for generating text with tool calling.
 */
export type GenerateTextParams = {
  readonly prompt: string;
  readonly system?: string;
  readonly tools?: Record<string, unknown>;
  readonly activeTools?: string[];
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly maxSteps?: number;
};
```

- [ ] **Step 2: Verify typecheck passes**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No new errors

- [ ] **Step 3: Commit**

```bash
git add formsurf/src/lib/effect/services/analysis-types.ts
git commit -m "feat(analysis): add shared analysis pipeline types"
```

---

## Task 3: Contextual chunking in FormKnowledgeService

**Files:**
- Modify: `formsurf/src/lib/effect/services/FormKnowledgeService.ts:160-277,300-720`

This task adds heading hierarchy extraction and contextual prepending to chunks, plus `listDocuments` and `getDocumentOutline` methods.

- [ ] **Step 1: Add heading extraction helper**

In `formsurf/src/lib/effect/services/FormKnowledgeService.ts`, add after the `parseKnowledgeFile` function (after line 204):

```typescript
/**
 * Extract markdown heading hierarchy from content.
 * Returns array of { level, text, offset } for building heading paths.
 */
function extractHeadings(
  content: string,
): Array<{ level: number; text: string; offset: number }> {
  const headings: Array<{ level: number; text: string; offset: number }> = [];
  const lines = content.split("\n");
  let offset = 0;
  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+)$/);
    if (match) {
      headings.push({
        level: match[1].length,
        text: match[2].trim(),
        offset,
      });
    }
    offset += line.length + 1; // +1 for newline
  }
  return headings;
}

/**
 * Build the heading hierarchy path for a given character offset.
 * Returns a string like "[Title > Section > Subsection]".
 */
function buildHeadingPath(
  headings: Array<{ level: number; text: string; offset: number }>,
  chunkOffset: number,
): string {
  const activeHeadings: Array<{ level: number; text: string }> = [];
  for (const heading of headings) {
    if (heading.offset > chunkOffset) break;
    // Remove headings at same or deeper level (they're replaced)
    while (
      activeHeadings.length > 0 &&
      activeHeadings[activeHeadings.length - 1].level >= heading.level
    ) {
      activeHeadings.pop();
    }
    activeHeadings.push({ level: heading.level, text: heading.text });
  }
  if (activeHeadings.length === 0) return "";
  return `[${activeHeadings.map((h) => h.text).join(" > ")}] `;
}
```

- [ ] **Step 2: Update addFileChunks to prepend heading context**

Replace the `addFileChunks` method. The key change is extracting headings from the file content, splitting text, computing each chunk's character offset, and prepending the heading path. In the existing `addFileChunks` function (around line 322-384), replace the chunk processing loop:

Find the block starting with `const chunks = yield* Effect.promise(` inside `addFileChunks` and replace the entire function body:

```typescript
const addFileChunks = (
  file: KnowledgeFile,
  contentHash: string,
  collection: Awaited<ReturnType<typeof client.getCollection>>,
  collectionName: string,
) =>
  Effect.gen(function* () {
    const rawChunks = yield* Effect.promise(() =>
      textSplitter.splitText(file.content),
    );

    if (rawChunks.length === 0) return 0;

    // Extract heading structure for contextual prepending
    const headings = extractHeadings(file.content);

    const ids: string[] = [];
    const documents: string[] = [];
    const metadatas: KnowledgeMetadata[] = [];

    // Track character offset for heading path computation
    let searchOffset = 0;
    for (let i = 0; i < rawChunks.length; i++) {
      const rawChunk = rawChunks[i];
      // Find this chunk's position in the original content
      const chunkOffset = file.content.indexOf(rawChunk, searchOffset);
      const effectiveOffset = chunkOffset >= 0 ? chunkOffset : searchOffset;
      searchOffset = effectiveOffset + rawChunk.length;

      // Prepend heading hierarchy for contextual embedding
      const headingPath = buildHeadingPath(headings, effectiveOffset);
      const contextualChunk = headingPath + rawChunk;

      ids.push(`${hashString(file.filePath)}-${String(i)}`);
      documents.push(contextualChunk);
      metadatas.push({
        filename: file.filename,
        title: file.title,
        chunk_index: String(i),
        total_chunks: String(rawChunks.length),
        content_hash: contentHash,
        ...(file.url && { url: file.url }),
        ...(file.eurLexUri && { eurLexUri: file.eurLexUri }),
      });
    }

    // Add chunks in batches to avoid embedding API token limits
    for (
      let batchStart = 0;
      batchStart < ids.length;
      batchStart += EMBEDDING_BATCH_SIZE
    ) {
      const batchEnd = Math.min(
        batchStart + EMBEDDING_BATCH_SIZE,
        ids.length,
      );
      const batchIds = ids.slice(batchStart, batchEnd);
      const batchDocs = documents.slice(batchStart, batchEnd);
      const batchMeta = metadatas.slice(batchStart, batchEnd);

      yield* Effect.tryPromise({
        try: () =>
          collection.add({
            ids: batchIds,
            documents: batchDocs,
            metadatas: batchMeta,
          }),
        catch: (cause) =>
          new ChromaIngestError({
            collection: collectionName,
            documentCount: batchDocs.length,
            cause,
          }),
      });
    }

    return rawChunks.length;
  });
```

- [ ] **Step 3: Add listDocuments method**

Add to the service return object (before the `return {` block around line 735):

```typescript
const listDocuments = (
  collectionName: string,
): Effect.Effect<
  Array<{
    filename: string;
    title: string;
    url: string | null;
    chunkCount: number;
  }>,
  ChromaConnectionError | ChromaQueryError
> =>
  Effect.gen(function* () {
    const collection = yield* Effect.tryPromise({
      try: () =>
        client.getCollection({
          name: collectionName,
          embeddingFunction,
        }),
      catch: (cause) =>
        new ChromaConnectionError({ url: "ChromaDB", cause }),
    });

    const results = yield* Effect.tryPromise({
      try: () => collection.get({ include: ["metadatas"] }),
      catch: (cause) =>
        new ChromaQueryError({
          collection: collectionName,
          query: "listDocuments",
          cause,
        }),
    });

    // Group by filename, extract unique documents
    const docMap = new Map<
      string,
      { title: string; url: string | null; chunkCount: number }
    >();
    for (const meta of results.metadatas) {
      const m = meta as KnowledgeMetadata | null;
      if (!m?.filename || !m.title) continue;
      const existing = docMap.get(m.filename);
      if (existing) {
        existing.chunkCount++;
      } else {
        docMap.set(m.filename, {
          title: m.title,
          url: m.url ?? null,
          chunkCount: 1,
        });
      }
    }

    return Array.from(docMap.entries()).map(([filename, info]) => ({
      filename,
      ...info,
    }));
  }).pipe(
    Effect.withSpan("formKnowledge.listDocuments", {
      attributes: { collection: collectionName },
    }),
  );
```

- [ ] **Step 4: Add getDocumentOutline method**

Add to the service return object, right after `listDocuments`:

```typescript
const getDocumentOutline = (
  formId: string,
  filename: string,
): Effect.Effect<
  {
    filename: string;
    title: string;
    headings: Array<{ level: number; text: string }>;
  },
  NotFoundError
> =>
  Effect.gen(function* () {
    const dirName = findFormDirectory(formId);
    if (!dirName) {
      return yield* new NotFoundError({ resource: "Form", id: formId });
    }

    const knowledgeDir = path.join(FORMS_DIR, dirName, "knowledge");
    const filePath = path.join(knowledgeDir, filename);

    if (!fs.existsSync(filePath)) {
      return yield* new NotFoundError({
        resource: "KnowledgeFile",
        id: filename,
      });
    }

    const rawContent = fs.readFileSync(filePath, "utf-8");
    const parsed = parseKnowledgeFile(rawContent, filename);
    if (!parsed) {
      return yield* new NotFoundError({
        resource: "KnowledgeFile",
        id: filename,
      });
    }

    const headings = extractHeadings(parsed.content);
    return {
      filename,
      title: parsed.title,
      headings: headings.map(({ level, text }) => ({ level, text })),
    };
  }).pipe(
    Effect.withSpan("formKnowledge.getDocumentOutline", {
      attributes: { formId, filename },
    }),
  );
```

- [ ] **Step 5: Add new methods to the return statement**

Update the return block (around line 735) to include the new methods:

```typescript
return {
  getKnowledgeFiles,
  ingestFormKnowledge,
  ingestAllForms,
  searchKnowledge,
  listDocuments,
  getDocumentOutline,
  checkHealth,
};
```

- [ ] **Step 6: Verify typecheck passes**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No new errors

- [ ] **Step 7: Commit**

```bash
git add formsurf/src/lib/effect/services/FormKnowledgeService.ts
git commit -m "feat(retrieval): add contextual chunking and document browsing to FormKnowledgeService"
```

---

## Task 4: RetrievalService

**Files:**
- Create: `formsurf/src/lib/effect/services/RetrievalService.ts`

- [ ] **Step 1: Create RetrievalService**

Create `formsurf/src/lib/effect/services/RetrievalService.ts`:

```typescript
/**
 * Configurable retrieval service for knowledge base operations.
 *
 * Wraps FormKnowledgeService with higher-level strategies:
 * - Coverage-aware retrieval (ensure all source docs represented)
 * - Re-ranking via Mistral rerank API
 * - Document browsing (listDocuments, searchByDocument, getDocumentOutline)
 *
 * Used by both chat (lightweight config) and analysis (heavy config).
 *
 * Dependencies: FormKnowledgeService
 */
import "server-only";

import { Effect } from "effect";

import { AIError, ChromaConnectionError, ChromaQueryError } from "../errors";
import type {
  DocumentInfo,
  DocumentOutline,
  RetrievalConfig,
} from "./analysis-types";
import { FormKnowledgeService } from "./FormKnowledgeService";
import type { SearchResult, SourceDocument } from "./FormKnowledgeService";

// =============================================================================
// Configuration
// =============================================================================

const DEFAULT_MAX_RESULTS = 5;
const DEFAULT_MIN_RELEVANCE = 0.3;
const RERANK_OVER_RETRIEVE_FACTOR = 4;

// =============================================================================
// Mistral Rerank
// =============================================================================

/**
 * Call Mistral's rerank API directly.
 * The @ai-sdk/mistral provider does not expose reranking,
 * so we call the REST API.
 */
function mistralRerank(
  query: string,
  documents: string[],
  topK: number,
): Effect.Effect<number[], AIError> {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) {
    return Effect.fail(
      new AIError({
        cause: null,
        message: "MISTRAL_API_KEY required for reranking",
        provider: "mistral",
      }),
    );
  }

  return Effect.tryPromise({
    try: async () => {
      const response = await fetch("https://api.mistral.ai/v1/rerank", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "mistral-rerank-latest",
          query,
          documents,
          top_k: topK,
        }),
      });

      if (!response.ok) {
        throw new Error(
          `Mistral rerank failed: ${String(response.status)} ${response.statusText}`,
        );
      }

      const data = (await response.json()) as {
        results: Array<{ index: number; relevance_score: number }>;
      };

      // Return original indexes sorted by relevance
      return data.results
        .sort((a, b) => b.relevance_score - a.relevance_score)
        .map((r) => r.index);
    },
    catch: (cause) =>
      new AIError({
        cause,
        message:
          cause instanceof Error ? cause.message : "Mistral rerank failed",
        provider: "mistral",
        retryable: true,
      }),
  });
}

// =============================================================================
// RetrievalService
// =============================================================================

export class RetrievalService extends Effect.Service<RetrievalService>()(
  "RetrievalService",
  {
    dependencies: [FormKnowledgeService.Default],
    effect: Effect.gen(function* () {
      const knowledge = yield* FormKnowledgeService;

      /**
       * Search with optional reranking and coverage enforcement.
       */
      const search = (
        query: string,
        collection: string,
        config?: RetrievalConfig,
      ): Effect.Effect<
        SearchResult,
        ChromaConnectionError | ChromaQueryError | AIError
      > =>
        Effect.gen(function* () {
          const maxResults = config?.maxResults ?? DEFAULT_MAX_RESULTS;
          const minRelevance = config?.minRelevance ?? DEFAULT_MIN_RELEVANCE;
          const shouldRerank = config?.rerank === true;
          const shouldCover = config?.coverage === "best-effort";

          // Over-retrieve if reranking
          const retrieveCount = shouldRerank
            ? maxResults * RERANK_OVER_RETRIEVE_FACTOR
            : maxResults;

          // Initial search
          const initialResult = yield* knowledge.searchKnowledge({
            query,
            collection,
            maxResults: retrieveCount,
          });

          let documents = [...initialResult.documents];

          // Rerank if enabled
          if (shouldRerank && documents.length > 1) {
            const contents = documents.map((d) => d.content);
            const rankedIndexes = yield* mistralRerank(
              query,
              contents,
              maxResults,
            );
            const reranked: SourceDocument[] = [];
            for (const idx of rankedIndexes) {
              if (idx < documents.length) {
                reranked.push(documents[idx]);
              }
            }
            documents = reranked;
          }

          // Apply relevance filter
          documents = documents.filter(
            (d) => d.relevance === undefined || d.relevance >= minRelevance,
          );

          // Coverage: ensure all source files are represented
          if (shouldCover) {
            const representedFiles = new Set(
              documents.map((d) =>
                d.mediaType === "file" ? d.filename : d.url,
              ),
            );

            const allDocs = yield* knowledge.listDocuments(collection);
            const missingFiles = allDocs.filter(
              (d) => !representedFiles.has(d.filename),
            );

            for (const missing of missingFiles) {
              const coverageResult = yield* knowledge.searchKnowledge({
                query,
                collection,
                maxResults: 1,
              }).pipe(
                // Filter to this specific file by re-searching
                // ChromaDB doesn't support where + queryTexts together cleanly,
                // so we search broadly and filter
                Effect.map((r) => ({
                  ...r,
                  documents: r.documents.filter((d) => {
                    if (d.mediaType === "file")
                      return d.filename === missing.filename;
                    return false;
                  }),
                })),
              );

              for (const doc of coverageResult.documents) {
                if (
                  doc.relevance === undefined ||
                  doc.relevance >= minRelevance
                ) {
                  documents.push(doc);
                }
              }
            }
          }

          // Re-index documents sequentially
          const indexed = documents.map((d, i) => ({ ...d, index: i }));

          return {
            query,
            collection,
            documents: indexed,
          };
        }).pipe(
          Effect.withSpan("retrieval.search", {
            attributes: { collection, rerank: config?.rerank ?? false },
          }),
        );

      /**
       * List all documents in a knowledge base collection.
       */
      const listDocuments = (
        collection: string,
      ): Effect.Effect<
        DocumentInfo[],
        ChromaConnectionError | ChromaQueryError
      > =>
        knowledge.listDocuments(collection).pipe(
          Effect.withSpan("retrieval.listDocuments", {
            attributes: { collection },
          }),
        );

      /**
       * Search within a specific source document.
       */
      const searchByDocument = (
        query: string,
        collection: string,
        filename: string,
        config?: RetrievalConfig,
      ): Effect.Effect<
        SearchResult,
        ChromaConnectionError | ChromaQueryError
      > =>
        Effect.gen(function* () {
          const maxResults = config?.maxResults ?? DEFAULT_MAX_RESULTS;
          const result = yield* knowledge.searchKnowledge({
            query,
            collection,
            maxResults: maxResults * 2, // Over-retrieve to compensate for filtering
          });

          // Filter to only chunks from the target file
          const filtered = result.documents.filter((d) => {
            if (d.mediaType === "file") return d.filename === filename;
            return false;
          });

          return {
            ...result,
            documents: filtered.slice(0, maxResults).map((d, i) => ({
              ...d,
              index: i,
            })),
          };
        }).pipe(
          Effect.withSpan("retrieval.searchByDocument", {
            attributes: { collection, filename },
          }),
        );

      /**
       * Get the heading structure of a knowledge file.
       */
      const getDocumentOutline = (
        formId: string,
        filename: string,
      ): Effect.Effect<DocumentOutline, import("../errors").NotFoundError> =>
        knowledge.getDocumentOutline(formId, filename).pipe(
          Effect.withSpan("retrieval.getDocumentOutline", {
            attributes: { formId, filename },
          }),
        );

      return {
        search,
        listDocuments,
        searchByDocument,
        getDocumentOutline,
      };
    }),
  },
) {}
```

- [ ] **Step 2: Verify typecheck passes**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No new errors

- [ ] **Step 3: Commit**

```bash
git add formsurf/src/lib/effect/services/RetrievalService.ts
git commit -m "feat(retrieval): add RetrievalService with rerank, coverage, and browsing"
```

---

## Task 5: GenerationService

**Files:**
- Create: `formsurf/src/lib/effect/services/GenerationService.ts`

- [ ] **Step 1: Create GenerationService**

Create `formsurf/src/lib/effect/services/GenerationService.ts`:

```typescript
/**
 * Generation service for structured output and text generation.
 *
 * Provides composable primitives for AI generation with retry logic.
 * Used by form-owned analyze functions.
 *
 * Dependencies: AIProvider, AIProviderConfig
 */
import "server-only";

import {
  generateText,
  type GenerateTextResult as AISDKGenerateTextResult,
  Output,
  type ToolSet,
  stepCountIs,
} from "ai";
import { Effect, Schedule } from "effect";

import { AIError } from "../errors";
import { AIProvider, AIProviderLayer } from "./AIProvider";
import { AIProviderConfig } from "./AIProviderConfig";
import type { GenerateObjectParams, GenerateTextParams } from "./analysis-types";

// =============================================================================
// GenerationService
// =============================================================================

export class GenerationService extends Effect.Service<GenerationService>()(
  "GenerationService",
  {
    dependencies: [AIProviderLayer],
    effect: Effect.gen(function* () {
      const provider = yield* AIProvider;
      const config = yield* AIProviderConfig;

      /**
       * Generate a structured object from a Zod schema.
       * Includes retry with exponential backoff for transient failures.
       */
      const generateObject = <T>(
        params: GenerateObjectParams<T>,
      ): Effect.Effect<T, AIError> =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: () =>
              generateText({
                model: provider.languageModel,
                output: Output.object({ schema: params.schema }),
                prompt: params.prompt,
                system: params.system,
                temperature: params.temperature ?? 0.3,
                maxOutputTokens: params.maxTokens,
                providerOptions: {
                  mistral: {
                    structuredOutputs: true,
                  },
                },
              }),
            catch: (cause) =>
              new AIError({
                cause,
                message:
                  cause instanceof Error
                    ? cause.message
                    : "Structured output generation failed",
                provider: config.providerName,
                retryable: true,
              }),
          });

          if (!result.output) {
            return yield* new AIError({
              cause: null,
              message: "Model did not generate a valid object",
              provider: config.providerName,
              retryable: true,
            });
          }

          return result.output as T;
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("1 second"),
            while: (error) =>
              error._tag === "AIError" && error.retryable === true,
          }),
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("generation.generateObject", {
            attributes: { provider: config.providerName },
          }),
        );

      /**
       * Generate text with tool calling support.
       * Used for agent loops and multi-step generation.
       */
      const generateTextWithTools = (
        params: GenerateTextParams,
      ): Effect.Effect<AISDKGenerateTextResult<ToolSet>, AIError> =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: () =>
              generateText({
                model: provider.languageModel,
                tools: params.tools as ToolSet,
                activeTools: params.activeTools,
                prompt: params.prompt,
                system: params.system,
                temperature: params.temperature ?? 0.3,
                maxOutputTokens: params.maxTokens,
                stopWhen: stepCountIs(params.maxSteps ?? 10),
                providerOptions: {
                  mistral: { parallelToolCalls: true },
                },
              }),
            catch: (cause) =>
              new AIError({
                cause,
                message:
                  cause instanceof Error
                    ? cause.message
                    : "Text generation failed",
                provider: config.providerName,
                retryable: true,
              }),
          });

          return result;
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("1 second"),
            while: (error) =>
              error._tag === "AIError" && error.retryable === true,
          }),
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("generation.generateText", {
            attributes: { provider: config.providerName },
          }),
        );

      return {
        generateObject,
        generateText: generateTextWithTools,
      };
    }),
  },
) {}
```

- [ ] **Step 2: Verify typecheck passes**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No new errors

- [ ] **Step 3: Commit**

```bash
git add formsurf/src/lib/effect/services/GenerationService.ts
git commit -m "feat(generation): add GenerationService with structured output and retry"
```

---

## Task 6: CitationService

**Files:**
- Create: `formsurf/src/lib/effect/services/CitationService.ts`

- [ ] **Step 1: Create CitationService**

Create `formsurf/src/lib/effect/services/CitationService.ts`:

```typescript
/**
 * Citation tracking and validation service.
 *
 * Collects source documents from agent tool results and validates
 * that citation indexes in generated reports reference real sources.
 */
import "server-only";

import { Effect } from "effect";

import { CitationValidationError } from "../errors";
import type { SourceDocument } from "./FormKnowledgeService";

// =============================================================================
// Types
// =============================================================================

type CitationValidationResult = {
  readonly valid: boolean;
  readonly invalidIndexes: readonly number[];
};

// =============================================================================
// CitationService
// =============================================================================

export class CitationService extends Effect.Service<CitationService>()(
  "CitationService",
  {
    effect: Effect.succeed({
      /**
       * Validate that all citation indexes in a report reference existing sources.
       *
       * Walks the report object tree looking for `citations` arrays with `indexes`
       * fields, and checks each index exists in the sources array.
       */
      validateCitations: (
        report: unknown,
        sources: readonly SourceDocument[],
      ): Effect.Effect<CitationValidationResult, CitationValidationError> =>
        Effect.gen(function* () {
          const sourceIndexes = new Set(sources.map((s) => s.index));
          const invalidIndexes: number[] = [];

          // Recursively find all citation indexes in the report
          function findCitationIndexes(obj: unknown): void {
            if (obj === null || obj === undefined) return;
            if (Array.isArray(obj)) {
              for (const item of obj) findCitationIndexes(item);
              return;
            }
            if (typeof obj === "object") {
              const record = obj as Record<string, unknown>;
              // Check if this object has a citations array
              if (Array.isArray(record.citations)) {
                for (const citation of record.citations) {
                  if (
                    citation &&
                    typeof citation === "object" &&
                    Array.isArray(
                      (citation as Record<string, unknown>).indexes,
                    )
                  ) {
                    for (const idx of (
                      citation as Record<string, unknown>
                    ).indexes as number[]) {
                      if (!sourceIndexes.has(idx)) {
                        invalidIndexes.push(idx);
                      }
                    }
                  }
                }
              }
              // Recurse into all values
              for (const value of Object.values(record)) {
                findCitationIndexes(value);
              }
            }
          }

          findCitationIndexes(report);

          if (invalidIndexes.length > 0) {
            yield* Effect.logWarning("Invalid citation indexes found", {
              invalidIndexes,
              availableIndexes: Array.from(sourceIndexes),
            });
            return yield* new CitationValidationError({
              message: `Report references ${String(invalidIndexes.length)} non-existent source(s)`,
              invalidIndexes,
            });
          }

          return { valid: true, invalidIndexes: [] };
        }),

      /**
       * Collect unique source documents from multiple search results.
       * Re-indexes documents sequentially.
       */
      collectSources: (
        results: ReadonlyArray<{ documents: readonly SourceDocument[] }>,
      ): SourceDocument[] => {
        const seen = new Set<string>();
        const sources: SourceDocument[] = [];
        let index = 0;

        for (const result of results) {
          for (const doc of result.documents) {
            const key =
              doc.mediaType === "url"
                ? `url:${doc.url}`
                : `file:${doc.filename}`;
            const contentKey = `${key}:${doc.content.slice(0, 100)}`;
            if (seen.has(contentKey)) continue;
            seen.add(contentKey);
            sources.push({ ...doc, index });
            index++;
          }
        }

        return sources;
      },
    }),
  },
) {}
```

- [ ] **Step 2: Verify typecheck passes**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No new errors

- [ ] **Step 3: Commit**

```bash
git add formsurf/src/lib/effect/services/CitationService.ts
git commit -m "feat(citations): add CitationService for validation and collection"
```

---

## Task 7: Research agent tools and factory

**Files:**
- Create: `formsurf/src/lib/ai/agents/research-tools.ts`
- Create: `formsurf/src/lib/ai/agents/research-agent.ts`

- [ ] **Step 1: Create research tools**

Create `formsurf/src/lib/ai/agents/research-tools.ts`. These are AI SDK tool definitions that wrap RetrievalService methods for use as `ToolLoopAgent` tools:

```typescript
/**
 * AI SDK tool definitions for the research agent.
 *
 * Wraps RetrievalService methods as tools that can be passed to
 * ToolLoopAgent for agentic knowledge base exploration.
 */
import { tool } from "ai";
import type { Effect } from "effect";
import { z } from "zod";

import type { RetrievalConfig } from "@/lib/effect/services/analysis-types";
import type { SearchResult, SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import type { DocumentInfo, DocumentOutline } from "@/lib/effect/services/analysis-types";

/**
 * Interface for retrieval methods needed by research tools.
 * Avoids importing the full RetrievalService class (which has server-only).
 */
type RetrievalMethods = {
  search: (
    query: string,
    collection: string,
    config?: RetrievalConfig,
  ) => Effect.Effect<SearchResult, unknown>;
  listDocuments: (
    collection: string,
  ) => Effect.Effect<DocumentInfo[], unknown>;
  searchByDocument: (
    query: string,
    collection: string,
    filename: string,
    config?: RetrievalConfig,
  ) => Effect.Effect<SearchResult, unknown>;
  getDocumentOutline: (
    formId: string,
    filename: string,
  ) => Effect.Effect<DocumentOutline, unknown>;
};

/**
 * Create the tool set for the research agent.
 *
 * @param retrieval - RetrievalService instance (resolved from Effect)
 * @param collection - ChromaDB collection name
 * @param formId - Form ID for document outline lookups
 * @param config - Optional retrieval config for search operations
 */
export function createResearchTools(
  retrieval: RetrievalMethods,
  collection: string,
  formId: string,
  config: RetrievalConfig | undefined,
  runEffect: <A, E>(effect: Effect.Effect<A, E>) => Promise<A>,
) {
  return {
    semanticSearch: tool({
      description:
        "Search the knowledge base by meaning. Use this to find information about a topic.",
      parameters: z.object({
        query: z
          .string()
          .describe("The search query — be specific about what you need"),
      }),
      execute: async ({ query }) => {
        const result = await runEffect(
          retrieval.search(query, collection, config),
        );
        return {
          documents: result.documents.map((d) => ({
            index: d.index,
            title: d.title,
            content: d.content,
            relevance: d.relevance,
          })),
        };
      },
    }),

    listDocuments: tool({
      description:
        "List all documents in the knowledge base. Use this first to understand what sources are available.",
      parameters: z.object({}),
      execute: async () => {
        const docs = await runEffect(retrieval.listDocuments(collection));
        return { documents: docs };
      },
    }),

    searchByDocument: tool({
      description:
        "Search within a specific document by filename. Use this to drill into a particular source.",
      parameters: z.object({
        query: z.string().describe("What to search for within the document"),
        filename: z
          .string()
          .describe("The filename of the document to search within"),
      }),
      execute: async ({ query, filename }) => {
        const result = await runEffect(
          retrieval.searchByDocument(query, collection, filename, config),
        );
        return {
          documents: result.documents.map((d) => ({
            index: d.index,
            title: d.title,
            content: d.content,
          })),
        };
      },
    }),

    getDocumentOutline: tool({
      description:
        "Get the heading structure of a document. Use this to understand what a document covers before searching it.",
      parameters: z.object({
        filename: z
          .string()
          .describe("The filename of the document to outline"),
      }),
      execute: async ({ filename }) => {
        const outline = await runEffect(
          retrieval.getDocumentOutline(formId, filename),
        );
        return outline;
      },
    }),
  };
}
```

- [ ] **Step 2: Create research agent factory**

Create `formsurf/src/lib/ai/agents/research-agent.ts`:

```typescript
/**
 * Prebuilt research agent factory.
 *
 * Creates a ToolLoopAgent that explores a knowledge base and returns
 * a condensed research brief with source references. Runs with its own
 * context window so the caller's context stays clean.
 *
 * Uses AI SDK v6's ToolLoopAgent for the agentic loop.
 */
import "server-only";

import { Output, ToolLoopAgent } from "ai";
import { Effect, Runtime } from "effect";
import { z } from "zod";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";
import { AIProvider } from "@/lib/effect/services/AIProvider";
import { AIError } from "@/lib/effect/errors";
import type { ResearchAgentConfig, ResearchResult } from "@/lib/effect/services/analysis-types";
import { createResearchTools } from "./research-tools";

// =============================================================================
// Research Brief Schema
// =============================================================================

const researchBriefSchema = z.object({
  brief: z
    .string()
    .describe(
      "A comprehensive research summary covering all relevant findings from the knowledge base. " +
        "Organize by topic. Reference source documents by their titles.",
    ),
  sourceIndexes: z
    .array(z.number())
    .describe("All document indexes that were referenced in the research"),
});

// =============================================================================
// Default System Prompt
// =============================================================================

const DEFAULT_RESEARCH_PROMPT = `You are a research agent exploring a knowledge base to gather information for an analysis report.

## Your Process
1. Start by listing all available documents to understand the knowledge base scope.
2. For each document that seems relevant, get its outline to understand its structure.
3. Search for specific topics using semantic search.
4. Drill into specific documents when you need details from a particular source.
5. Once you have gathered sufficient information, produce a comprehensive research brief.

## Requirements
- Be thorough — explore ALL available documents, not just the first few results.
- Include specific details, article numbers, and requirements from the sources.
- Reference source documents by their titles in your brief.
- Track which document indexes you used so citations can be maintained.
- Your brief will be used by a generation agent that cannot see the original documents, so include all relevant details.`;

// =============================================================================
// Factory
// =============================================================================

/**
 * Create and run a research agent that explores a knowledge base.
 *
 * Returns a condensed research brief and all source documents.
 * The agent runs with its own context window via ToolLoopAgent.
 */
export function createResearchAgent(
  config: ResearchAgentConfig,
): Effect.Effect<
  ResearchResult,
  AIError,
  RetrievalService | AIProvider
> {
  return Effect.gen(function* () {
    const retrieval = yield* RetrievalService;
    const provider = yield* AIProvider;
    const rt = yield* Effect.runtime<never>();

    // Bridge Effect to Promise for tool execute functions
    const runEffect = <A, E>(effect: Effect.Effect<A, E>) =>
      Runtime.runPromise(rt)(effect as Effect.Effect<A, never>);

    // Derive formId from collection name (collection = "{formId}-docs")
    const formId = config.collection.replace(/-docs$/, "");

    const tools = createResearchTools(
      retrieval,
      config.collection,
      formId,
      config.retrieval,
      runEffect,
    );

    // Collect all source documents from tool calls
    const allSources: SourceDocument[] = [];

    const agent = new ToolLoopAgent({
      id: "research-agent",
      model: provider.languageModel,
      tools,
      instructions: config.systemPrompt ?? DEFAULT_RESEARCH_PROMPT,
      output: Output.object({ schema: researchBriefSchema }),
      maxSteps: config.maxSteps ?? 10,
      temperature: 0.2,
      providerOptions: {
        mistral: { parallelToolCalls: true, structuredOutputs: true },
      },
      onStepFinish: (step) => {
        // Collect source documents from search tool results
        for (const toolResult of step.toolResults) {
          if (
            toolResult.toolName === "semanticSearch" ||
            toolResult.toolName === "searchByDocument"
          ) {
            const output = toolResult.result as {
              documents?: Array<SourceDocument>;
            };
            if (output.documents) {
              allSources.push(...output.documents);
            }
          }
        }
      },
    });

    const result = yield* Effect.tryPromise({
      try: () =>
        agent.generate({
          prompt: `Research the knowledge base in collection "${config.collection}" for locale "${config.locale}". Gather all relevant information for the analysis.`,
        }),
      catch: (cause) =>
        new AIError({
          cause,
          message:
            cause instanceof Error
              ? cause.message
              : "Research agent failed",
          provider: "mistral",
          retryable: true,
        }),
    });

    if (!result.output) {
      return yield* new AIError({
        cause: null,
        message: "Research agent did not produce a brief",
        provider: "mistral",
        retryable: true,
      });
    }

    // Deduplicate sources
    const seen = new Set<string>();
    const uniqueSources: SourceDocument[] = [];
    let idx = 0;
    for (const source of allSources) {
      const key = `${source.title}:${source.content.slice(0, 80)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueSources.push({ ...source, index: idx });
      idx++;
    }

    return {
      brief: result.output.brief,
      sources: uniqueSources,
    };
  }).pipe(
    Effect.retry({
      times: 1,
      while: (error) => error._tag === "AIError" && error.retryable === true,
    }),
    Effect.withSpan("researchAgent.run", {
      attributes: { collection: config.collection },
    }),
  );
}
```

- [ ] **Step 3: Verify typecheck passes**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No new errors. If there are import resolution issues with `ToolLoopAgent`, check the AI SDK exports — it may be exported as `Experimental_Agent`. Adjust the import accordingly.

- [ ] **Step 4: Commit**

```bash
git add formsurf/src/lib/ai/agents/research-tools.ts formsurf/src/lib/ai/agents/research-agent.ts
git commit -m "feat(research): add prebuilt research agent with browsable retrieval tools"
```

---

## Task 8: Update form types for optional analysis with analyze function

**Files:**
- Modify: `formsurf/src/forms/types.ts:62-258`

- [ ] **Step 1: Update AnalysisConfigurationBase**

In `formsurf/src/forms/types.ts`, replace the `AnalysisConfigurationBase` type (lines 62-108) with:

```typescript
/**
 * Base analysis configuration used in the registry-compatible Form type.
 *
 * The analyze function is an Effect program that takes form data and returns
 * a structured report. Forms own their pipeline — the framework only defines
 * the input/output contract.
 */
export type AnalysisConfigurationBase = {
  /**
   * The form's analysis pipeline as an Effect program.
   *
   * Receives validated form data and returns a report with sources.
   * The form composes framework primitives (RetrievalService, GenerationService,
   * CitationService) however it wants.
   */
  analyze: (
    input: import("@/lib/effect/services/analysis-types").AnalysisInput,
  ) => import("effect").Effect.Effect<
    import("@/lib/effect/services/analysis-types").AnalysisResult<unknown>,
    import("@/lib/effect/services/analysis-types").AnalysisError,
    import("@/lib/effect/services/RetrievalService").RetrievalService |
    import("@/lib/effect/services/GenerationService").GenerationService |
    import("@/lib/effect/services/CitationService").CitationService |
    import("@/lib/effect/services/AIProvider").AIProvider
  >;
  /**
   * React component for rendering the analysis report.
   */
  ReportComponent: React.ComponentType<{
    // biome-ignore lint/suspicious/noExplicitAny: Required for variance - component receives typed report at runtime
    report: any;
    locale?: string;
    sources: SourceDocument[];
    createdAt: string;
  }>;
};
```

- [ ] **Step 2: Update AnalysisConfiguration generic type**

Replace the `AnalysisConfiguration<TReport>` type (lines 128-142) with:

```typescript
/**
 * Type-safe analysis configuration for use with `defineForm()`.
 *
 * @template TReport - The type of the analysis report (inferred from reportSchema)
 */
export type AnalysisConfiguration<TReport> = {
  analyze: (
    input: import("@/lib/effect/services/analysis-types").AnalysisInput,
  ) => import("effect").Effect.Effect<
    import("@/lib/effect/services/analysis-types").AnalysisResult<TReport>,
    import("@/lib/effect/services/analysis-types").AnalysisError,
    import("@/lib/effect/services/RetrievalService").RetrievalService |
    import("@/lib/effect/services/GenerationService").GenerationService |
    import("@/lib/effect/services/CitationService").CitationService |
    import("@/lib/effect/services/AIProvider").AIProvider
  >;
  ReportComponent: React.ComponentType<{
    report: TReport;
    locale: string;
    sources: SourceDocument[];
    createdAt: string;
  }>;
};
```

- [ ] **Step 3: Make analysisConfiguration optional on Form type**

In the `Form` type (around line 188), change `analysisConfiguration` to optional:

```typescript
analysisConfiguration?: AnalysisConfigurationBase;
```

- [ ] **Step 4: Make analysisConfiguration optional on FormDefinition type**

In the `FormDefinition` type (around line 222), change:

```typescript
analysisConfiguration?: AnalysisConfiguration<TReport>;
```

- [ ] **Step 5: Remove old imports that are no longer needed**

Remove the `AnalysisToolName` import from the top of the file (line 12):

```typescript
// Remove this line:
import type { AnalysisToolName } from "@/lib/effect/services/AnalysisToolRegistry";
```

- [ ] **Step 6: Verify typecheck**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: Errors in files that still reference old `AnalysisConfigurationBase` properties (`systemPrompt`, `tools`, `temperature`, etc.). These will be fixed in subsequent tasks.

- [ ] **Step 7: Commit**

```bash
git add formsurf/src/forms/types.ts
git commit -m "feat(forms): update types for form-owned analysis pipeline"
```

---

## Task 9: AI Risk Assessment section schemas and analyze function

**Files:**
- Create: `formsurf/src/forms/ai-risk-assessment/section-schemas.ts`
- Create: `formsurf/src/forms/ai-risk-assessment/section-prompts.ts`
- Create: `formsurf/src/forms/ai-risk-assessment/analyze.ts`
- Modify: `formsurf/src/forms/ai-risk-assessment/form.ts`

- [ ] **Step 1: Create section schemas**

Create `formsurf/src/forms/ai-risk-assessment/section-schemas.ts`. These break the monolithic report schema into independently generable sections:

```typescript
/**
 * Section-level schemas for parallel report generation.
 *
 * Each section can be generated independently by GenerationService,
 * then merged into the full AnalysisReport.
 */
import { z } from "zod";

import {
  aiActClassificationSchema,
  citationsSchema,
  complianceAreaSchema,
  complianceStatusSchema,
  industryConsiderationsSchema,
  riskAssessmentSchema,
  roadmapItemSchema,
  scoreSchema,
} from "./report-schema";

// =============================================================================
// Section Schemas
// =============================================================================

export const executiveSummarySchema = z.object({
  overallScore: scoreSchema.describe("Overall compliance score (0-100)"),
  complianceLevel: complianceStatusSchema.describe("Overall compliance level"),
  keyStrengths: z
    .array(z.string())
    .describe("Top 3-5 key strengths identified"),
  criticalGaps: z
    .array(z.string())
    .describe("Most critical gaps that need immediate attention"),
  recommendationSummary: z
    .string()
    .describe("High-level summary of key recommendations"),
  citations: citationsSchema
    .optional()
    .describe("Key citations from knowledge base informing the executive summary"),
});

export const complianceAreasSchema = z.object({
  complianceAreas: z
    .array(complianceAreaSchema)
    .describe("Array of compliance area assessments"),
});

export const regulatoryAlignmentSchema = z.object({
  euAiAct: aiActClassificationSchema,
  gdprCompliance: z.object({
    score: scoreSchema,
    status: complianceStatusSchema,
    keyIssues: z.array(z.string()),
    dataProcessingLawfulness: z.enum(["lawful", "questionable", "unlawful"]),
  }),
  nationalRegulations: z
    .array(z.string())
    .describe("Relevant national regulations that may apply"),
});

export const implementationRoadmapSchema = z.object({
  immediate: z
    .array(roadmapItemSchema)
    .describe("Actions needed immediately (0-1 month)"),
  shortTerm: z
    .array(roadmapItemSchema)
    .describe("Short-term actions (1-3 months)"),
  mediumTerm: z
    .array(roadmapItemSchema)
    .describe("Medium-term actions (3-6 months)"),
  longTerm: z
    .array(roadmapItemSchema)
    .describe("Long-term actions (6+ months)"),
});

export const additionalConsiderationsSchema = z.object({
  stakeholderEngagement: z
    .array(z.string())
    .describe("Stakeholder engagement recommendations"),
  monitoring: z
    .array(z.string())
    .describe("Ongoing monitoring recommendations"),
  training: z
    .array(z.string())
    .describe("Training and capacity building recommendations"),
  documentation: z
    .array(z.string())
    .describe("Documentation improvements needed"),
});

export const metadataSchema = z.object({
  aiSystemName: z.string().describe("Name of the AI system analyzed"),
  organizationName: z.string().describe("Name of the organization"),
  analysisVersion: z
    .string()
    .describe("Version of the analysis framework used"),
});

export const industrySchema = industryConsiderationsSchema.optional();
```

- [ ] **Step 2: Create section prompts**

Create `formsurf/src/forms/ai-risk-assessment/section-prompts.ts`:

```typescript
/**
 * Section-specific prompt builders for the AI Risk Assessment analysis.
 *
 * Each function builds a focused prompt for generating one report section,
 * using the research brief and form data as context.
 */
import { getLanguageName } from "@/i18n/routing";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";

const LANGUAGE_INSTRUCTION = (locale: string) =>
  `\n\nCRITICAL: Write ALL text in ${getLanguageName(locale)}. Every field, heading, and recommendation must be in ${getLanguageName(locale)}.`;

const FORMAT_INSTRUCTION = `\n\nAll text must be plain text only. No markdown formatting (bold, italic, headings, bullets). The schema structure handles formatting.`;

const BASE_CONTEXT = (input: AnalysisInput, brief: string) =>
  `## Form Submission Data\n\n${input.prompt}\n\n## Research Findings\n\n${brief}`;

export function executiveSummaryPrompt(
  input: AnalysisInput,
  brief: string,
): string {
  return `You are an AI compliance expert. Generate an executive summary for this AI risk assessment.

${BASE_CONTEXT(input, brief)}

Provide an overall compliance score (0-100), compliance level, key strengths, critical gaps, and a recommendation summary. Reference specific findings from the research.${LANGUAGE_INSTRUCTION(input.locale)}${FORMAT_INSTRUCTION}`;
}

export function riskAssessmentPrompt(
  input: AnalysisInput,
  brief: string,
): string {
  return `You are an AI compliance expert. Generate a risk assessment for this AI system.

${BASE_CONTEXT(input, brief)}

Identify specific risks with likelihood, impact, and mitigation strategies. Include a risk matrix summary count. Reference regulatory requirements from the research.${LANGUAGE_INSTRUCTION(input.locale)}${FORMAT_INSTRUCTION}`;
}

export function regulatoryAlignmentPrompt(
  input: AnalysisInput,
  brief: string,
): string {
  return `You are an AI compliance expert. Assess regulatory alignment for this AI system.

${BASE_CONTEXT(input, brief)}

Classify under EU AI Act risk categories, assess GDPR compliance with specific issues, and identify relevant national regulations. Reference specific articles and requirements from the research.${LANGUAGE_INSTRUCTION(input.locale)}${FORMAT_INSTRUCTION}`;
}

export function complianceAreasPrompt(
  input: AnalysisInput,
  brief: string,
  priorContext: { executiveSummary: unknown; riskAssessment: unknown },
): string {
  return `You are an AI compliance expert. Generate detailed compliance area assessments.

${BASE_CONTEXT(input, brief)}

## Prior Analysis Context
Executive Summary: ${JSON.stringify(priorContext.executiveSummary)}
Risk Assessment: ${JSON.stringify(priorContext.riskAssessment)}

Based on the form data, research, and prior analysis, assess each relevant compliance area with scores, findings, and recommendations. Ensure consistency with the executive summary scores and risk assessment.${LANGUAGE_INSTRUCTION(input.locale)}${FORMAT_INSTRUCTION}`;
}

export function roadmapPrompt(
  input: AnalysisInput,
  brief: string,
  priorContext: { riskAssessment: unknown; complianceAreas: unknown },
): string {
  return `You are an AI compliance expert. Generate an implementation roadmap.

${BASE_CONTEXT(input, brief)}

## Prior Analysis Context
Risk Assessment: ${JSON.stringify(priorContext.riskAssessment)}
Compliance Areas: ${JSON.stringify(priorContext.complianceAreas)}

Create a prioritized roadmap with immediate, short-term, medium-term, and long-term actions. Each item should address specific findings from the risk assessment and compliance areas.${LANGUAGE_INSTRUCTION(input.locale)}${FORMAT_INSTRUCTION}`;
}

export function additionalConsiderationsPrompt(
  input: AnalysisInput,
  brief: string,
): string {
  return `You are an AI compliance expert. Generate additional considerations for this AI system.

${BASE_CONTEXT(input, brief)}

Provide recommendations for stakeholder engagement, ongoing monitoring, training, and documentation improvements.${LANGUAGE_INSTRUCTION(input.locale)}${FORMAT_INSTRUCTION}`;
}

export function metadataPrompt(input: AnalysisInput): string {
  return `Extract metadata from this form submission. Return the AI system name, organization name, and set analysis version to "2.0".

${input.prompt}${LANGUAGE_INSTRUCTION(input.locale)}${FORMAT_INSTRUCTION}`;
}
```

- [ ] **Step 3: Create the analyze function**

Create `formsurf/src/forms/ai-risk-assessment/analyze.ts`:

```typescript
/**
 * Analysis pipeline for the AI Risk Assessment form.
 *
 * Orchestrates: research subagent -> parallel section generation -> merge.
 */
import "server-only";

import { Effect } from "effect";

import { createResearchAgent } from "@/lib/ai/agents/research-agent";
import { CitationService } from "@/lib/effect/services/CitationService";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import type { AnalysisInput, AnalysisResult } from "@/lib/effect/services/analysis-types";
import type { AnalysisReport } from "./report-schema";
import {
  additionalConsiderationsSchema,
  complianceAreasSchema,
  executiveSummarySchema,
  implementationRoadmapSchema,
  industrySchema,
  metadataSchema,
  regulatoryAlignmentSchema,
} from "./section-schemas";
import { riskAssessmentSchema } from "./report-schema";
import {
  additionalConsiderationsPrompt,
  complianceAreasPrompt,
  executiveSummaryPrompt,
  metadataPrompt,
  regulatoryAlignmentPrompt,
  riskAssessmentPrompt,
  roadmapPrompt,
} from "./section-prompts";

export const analyze = (input: AnalysisInput) =>
  Effect.gen(function* () {
    // Phase 1: Research — subagent explores knowledge base
    const { brief, sources } = yield* createResearchAgent({
      collection: input.knowledgeCollection,
      locale: input.locale,
      retrieval: { rerank: true, coverage: "best-effort" },
      maxSteps: 12,
    });

    const generation = yield* GenerationService;

    // Phase 2: Parallel independent sections
    const [executiveSummary, riskAssessment, regulatoryAlignment, additionalConsiderations, metadata] =
      yield* Effect.all(
        [
          generation.generateObject({
            schema: executiveSummarySchema,
            prompt: executiveSummaryPrompt(input, brief),
          }),
          generation.generateObject({
            schema: riskAssessmentSchema,
            prompt: riskAssessmentPrompt(input, brief),
          }),
          generation.generateObject({
            schema: regulatoryAlignmentSchema,
            prompt: regulatoryAlignmentPrompt(input, brief),
          }),
          generation.generateObject({
            schema: additionalConsiderationsSchema,
            prompt: additionalConsiderationsPrompt(input, brief),
          }),
          generation.generateObject({
            schema: metadataSchema,
            prompt: metadataPrompt(input),
          }),
        ],
        { concurrency: 3 },
      );

    // Phase 3: Sequential sections that depend on earlier results
    const complianceAreas = yield* generation.generateObject({
      schema: complianceAreasSchema,
      prompt: complianceAreasPrompt(input, brief, {
        executiveSummary,
        riskAssessment,
      }),
    });

    const implementationRoadmap = yield* generation.generateObject({
      schema: implementationRoadmapSchema,
      prompt: roadmapPrompt(input, brief, {
        riskAssessment,
        complianceAreas,
      }),
    });

    // Phase 4: Merge into full report
    const report: AnalysisReport = {
      executiveSummary,
      ...complianceAreas,
      riskAssessment,
      regulatoryAlignment,
      implementationRoadmap,
      industryConsiderations: undefined,
      additionalConsiderations,
      metadata,
    };

    // Phase 5: Validate citations
    const citations = yield* CitationService;
    // Citation validation is best-effort — log warnings but don't fail
    yield* citations.validateCitations(report, sources).pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Citation validation failed", {
          message: error.message,
          invalidIndexes: error.invalidIndexes,
        }).pipe(Effect.as({ valid: false, invalidIndexes: error.invalidIndexes })),
      ),
    );

    return { report, sources: [...sources] } satisfies AnalysisResult<AnalysisReport>;
  }).pipe(
    Effect.withSpan("aiRiskAssessment.analyze"),
  );
```

- [ ] **Step 4: Update form.ts to use new analyze function**

Replace the `analysisConfiguration` in `formsurf/src/forms/ai-risk-assessment/form.ts` (lines 43-83):

```typescript
  analysisConfiguration: {
    analyze,
    ReportComponent: AIRiskAssessmentReport,
  },
```

And add the import at the top of the file:

```typescript
import { analyze } from "./analyze";
```

Remove the `analysisReportSchema` import since it's no longer used directly in the form config (it's used inside `analyze.ts` via `section-schemas.ts`).

- [ ] **Step 5: Verify typecheck**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: Errors in `actions.ts` and `FormService.ts` that still reference old properties. Fixed in next tasks.

- [ ] **Step 6: Commit**

```bash
git add formsurf/src/forms/ai-risk-assessment/section-schemas.ts formsurf/src/forms/ai-risk-assessment/section-prompts.ts formsurf/src/forms/ai-risk-assessment/analyze.ts formsurf/src/forms/ai-risk-assessment/form.ts
git commit -m "feat(ai-risk-assessment): form-owned analysis pipeline with section decomposition"
```

---

## Task 10: Wire services into AppLayer and update actions.ts

**Files:**
- Modify: `formsurf/src/lib/effect/services/index.ts`
- Modify: `formsurf/src/app/[locale]/form/[formSlug]/actions.ts`
- Modify: `formsurf/src/lib/effect/services/FormService.ts:310-334`

- [ ] **Step 1: Add new services to AppLayer**

Update `formsurf/src/lib/effect/services/index.ts`:

Add imports:

```typescript
import { CitationService } from "./CitationService";
import { GenerationService } from "./GenerationService";
import { RetrievalService } from "./RetrievalService";
```

Update `AppLayer` to include the new services:

```typescript
export const AppLayer = Layer.mergeAll(
  FormService.Default,
  AIService.Default,
  AnalysisStorageService.Default,
  ConversationService.Default,
  ContextBudgetService.Default,
  GuardrailsService.Default,
  FileStorageService.Default,
  RetrievalService.Default,
  GenerationService.Default,
  CitationService.Default,
).pipe(
  Layer.provideMerge(FormKnowledgeService.Default),
  Layer.provideMerge(StorageBackendLayer),
  Layer.provide(AIProviderConfigLayer),
);
```

- [ ] **Step 2: Update actions.ts**

In `formsurf/src/app/[locale]/form/[formSlug]/actions.ts`, update the `analyzeFormProgram` function (lines 134-171).

Replace lines 147-161 (the prompt building through AIService call):

```typescript
const analyzeFormProgram = (
  formId: string,
  locale: string,
  formData: FormData,
) =>
  Effect.gen(function* () {
    const form = yield* FormService.getById(formId, locale);
    const data = yield* validateFormData(formData, form);

    // Validate for injection patterns before passing to AI
    const guardrails = yield* GuardrailsService;
    yield* guardrails.validateFormData(data);

    if (!form.analysisConfiguration) {
      return yield* new NotFoundError({
        resource: "AnalysisConfiguration",
        id: formId,
      });
    }

    const prompt = yield* FormService.buildAnalysisPrompt(form, data, locale);

    const { report, sources } = yield* form.analysisConfiguration.analyze({
      formData: data as Record<string, import("@/forms/types").FieldValue>,
      prompt,
      locale,
      knowledgeCollection: getKnowledgeCollection(formId),
    });

    const uuid = yield* AnalysisStorageService.store({
      formId,
      report,
      sources: [...sources],
    });

    revalidateTag(`analysis-${uuid}`, ANALYSIS_CACHE_PROFILE);
    return { uuid, locale };
  });
```

Remove the `AIService` import if no longer used elsewhere in the file. Keep `NotFoundError` import (add if missing).

- [ ] **Step 3: Update FormService.buildAnalysisPrompt**

In `formsurf/src/lib/effect/services/FormService.ts`, the `buildAnalysisPrompt` method (lines 310-334) currently reads `config.systemPrompt`. Since forms now own their prompts, update it to just format the form data without prepending a system prompt:

```typescript
buildAnalysisPrompt: (
  form: Form,
  data: Record<string, unknown>,
  locale: string,
): Effect.Effect<string, ValidationError> =>
  Effect.gen(function* () {
    if (!form.analysisConfiguration) {
      return yield* new ValidationError({
        field: "form",
        message: "Form does not support analysis",
      });
    }

    // Get resolved field configs with translated labels
    const fieldConfigs = yield* Effect.promise(() =>
      prepareFieldConfigs(form.id, locale),
    );

    // Format data with field labels
    const formattedData = formatDataWithLabels(data, fieldConfigs);

    return `## Form Submission Data\n\n${formattedData}`;
  }),
```

- [ ] **Step 4: Update error handling in actions.ts**

Add `CitationValidationError` to the `catchTags` if you want to handle it explicitly, or let it fall through as an unhandled error (the `analyze` function already catches it internally as a warning). The existing error types should be sufficient since the `analyze` function's errors map to `AIError`, `ChromaQueryError`, etc.

Add `AIError` catch if not present in `catchTags` (it already is).

- [ ] **Step 5: Verify typecheck**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
git add formsurf/src/lib/effect/services/index.ts formsurf/src/app/[locale]/form/[formSlug]/actions.ts formsurf/src/lib/effect/services/FormService.ts
git commit -m "feat(analysis): wire new services into AppLayer and update actions.ts"
```

---

## Task 11: Remove old analysis code from AIService

**Files:**
- Modify: `formsurf/src/lib/effect/services/AIService.ts`
- Modify: `formsurf/src/lib/effect/services/types.ts`
- Delete: `formsurf/src/lib/effect/services/AnalysisToolRegistry.ts`

- [ ] **Step 1: Remove generateAnalysisObject from AIService**

In `formsurf/src/lib/effect/services/AIService.ts`:

Remove these imports (lines 38-44):
```typescript
// Remove:
import { AnalysisToolRegistry, AnalysisToolRegistryLayer } from "./AnalysisToolRegistry";
import type { SourceDocument } from "./FormKnowledgeService";
import type { GenerateAnalysisParams, StreamTextParams } from "./types";
// Replace with:
import type { StreamTextParams } from "./types";
```

Remove `AnalysisToolRegistryLayer` from the dependencies array (line 163):
```typescript
dependencies: [AIProviderLayer, ToolRegistryLayer],
```

Remove the `analysisRegistry` yield (line 169):
```typescript
// Remove: const analysisRegistry = yield* AnalysisToolRegistry;
```

Remove the entire `generateAnalysisObject` method (lines 272-429).

Also remove the `generateText`, `Output`, `stepCountIs` imports from "ai" (line 26-29) if they're only used by the removed method. Keep `streamText`, `smoothStream`, `convertToModelMessages`.

Remove the `getLanguageName` import (line 33) if only used by the removed method.

Remove the `Runtime`, `Schedule` imports from "effect" (line 32) if only used by the removed method. Keep `Effect`.

- [ ] **Step 2: Remove old types from types.ts**

In `formsurf/src/lib/effect/services/types.ts`:

Remove the `AnalysisToolName` import (line 13):
```typescript
// Remove: import type { AnalysisToolName } from "./AnalysisToolRegistry";
```

Remove the `SourceDocument` import (line 14):
```typescript
// Remove: import type { SourceDocument } from "./FormKnowledgeService";
```

Remove `GenerateAnalysisParams` (lines 97-112) and `GenerateAnalysisResult` (lines 120-125).

- [ ] **Step 3: Delete AnalysisToolRegistry**

Delete `formsurf/src/lib/effect/services/AnalysisToolRegistry.ts`.

- [ ] **Step 4: Verify typecheck passes**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No errors. If other files import `AnalysisToolName` or `GenerateAnalysisParams`, they need updating too — check imports.

- [ ] **Step 5: Run existing tests**

Run: `cd formsurf && pnpm test`
Expected: All existing tests pass (none test `generateAnalysisObject` directly).

- [ ] **Step 6: Commit**

```bash
git add formsurf/src/lib/effect/services/AIService.ts formsurf/src/lib/effect/services/types.ts
git rm formsurf/src/lib/effect/services/AnalysisToolRegistry.ts
git commit -m "refactor(analysis): remove generateAnalysisObject and AnalysisToolRegistry"
```

---

## Task 12: Integration tests

**Files:**
- Create: `formsurf/src/lib/effect/services/RetrievalService.integration.test.ts`
- Create: `formsurf/src/lib/effect/services/GenerationService.integration.test.ts`
- Create: `formsurf/src/lib/ai/agents/research-agent.integration.test.ts`
- Create: `formsurf/src/forms/ai-risk-assessment/analyze.integration.test.ts`

- [ ] **Step 1: RetrievalService integration test**

Create `formsurf/src/lib/effect/services/RetrievalService.integration.test.ts`:

```typescript
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";

import { FormKnowledgeService } from "./FormKnowledgeService";
import { RetrievalService } from "./RetrievalService";

// Skip if no ChromaDB available
const CHROMA_AVAILABLE = !!process.env.CHROMA_HOST;

describe.skipIf(!CHROMA_AVAILABLE)("RetrievalService integration", () => {
  // Build test layer
  const testLayer = RetrievalService.Default;

  it("search returns results from knowledge base", async () => {
    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      const result = yield* retrieval.search(
        "EU AI Act requirements",
        "ai-risk-assessment-docs",
      );
      expect(result.documents.length).toBeGreaterThan(0);
      expect(result.documents[0].content).toBeTruthy();
      expect(result.documents[0].title).toBeTruthy();
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("listDocuments returns all knowledge sources", async () => {
    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      const docs = yield* retrieval.listDocuments("ai-risk-assessment-docs");
      expect(docs.length).toBeGreaterThan(0);
      for (const doc of docs) {
        expect(doc.filename).toBeTruthy();
        expect(doc.title).toBeTruthy();
        expect(doc.chunkCount).toBeGreaterThan(0);
      }
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("searchByDocument filters to specific source", async () => {
    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      // First get a document name
      const docs = yield* retrieval.listDocuments("ai-risk-assessment-docs");
      expect(docs.length).toBeGreaterThan(0);
      const targetFile = docs[0].filename;

      // Search within that specific document
      const result = yield* retrieval.searchByDocument(
        "requirements",
        "ai-risk-assessment-docs",
        targetFile,
      );

      // All results should be from the target file
      for (const doc of result.documents) {
        if (doc.mediaType === "file") {
          expect(doc.filename).toBe(targetFile);
        }
      }
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });

  it("coverage-aware search includes results from all sources", async () => {
    const program = Effect.gen(function* () {
      const retrieval = yield* RetrievalService;
      const allDocs = yield* retrieval.listDocuments("ai-risk-assessment-docs");

      const result = yield* retrieval.search(
        "AI compliance requirements",
        "ai-risk-assessment-docs",
        { coverage: "best-effort", maxResults: 10 },
      );

      // Should have at least some results
      expect(result.documents.length).toBeGreaterThan(0);
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  });
});
```

- [ ] **Step 2: GenerationService integration test**

Create `formsurf/src/lib/effect/services/GenerationService.integration.test.ts`:

```typescript
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { GenerationService } from "./GenerationService";

const HAS_API_KEY = !!process.env.MISTRAL_API_KEY || !!process.env.OPENAI_API_KEY;

describe.skipIf(!HAS_API_KEY)("GenerationService integration", () => {
  const testLayer = GenerationService.Default;

  it("generateObject produces valid structured output", async () => {
    const testSchema = z.object({
      name: z.string().describe("A fruit name"),
      color: z.string().describe("The fruit's primary color"),
      tasty: z.boolean().describe("Whether the fruit is generally considered tasty"),
    });

    const program = Effect.gen(function* () {
      const generation = yield* GenerationService;
      const result = yield* generation.generateObject({
        schema: testSchema,
        prompt: "Describe an apple.",
      });

      expect(result.name).toBeTruthy();
      expect(result.color).toBeTruthy();
      expect(typeof result.tasty).toBe("boolean");
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  }, 30_000);

  it("generateText returns a text response", async () => {
    const program = Effect.gen(function* () {
      const generation = yield* GenerationService;
      const result = yield* generation.generateText({
        prompt: "Say hello in one word.",
        maxSteps: 1,
      });

      expect(result.text).toBeTruthy();
    });

    await Effect.runPromise(program.pipe(Effect.provide(testLayer)));
  }, 30_000);
});
```

- [ ] **Step 3: Research agent integration test**

Create `formsurf/src/lib/ai/agents/research-agent.integration.test.ts`:

```typescript
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";

import { createResearchAgent } from "./research-agent";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";
import { AIProviderLayer } from "@/lib/effect/services/AIProvider";

const HAS_SERVICES =
  (!!process.env.MISTRAL_API_KEY || !!process.env.OPENAI_API_KEY) &&
  !!process.env.CHROMA_HOST;

describe.skipIf(!HAS_SERVICES)("createResearchAgent integration", () => {
  const testLayer = RetrievalService.Default.pipe(
    Layer.provideMerge(AIProviderLayer),
  );

  it("produces a research brief with sources", async () => {
    const program = createResearchAgent({
      collection: "ai-risk-assessment-docs",
      locale: "en",
      maxSteps: 5, // Limit for test speed
    });

    const result = await Effect.runPromise(
      program.pipe(Effect.provide(testLayer)),
    );

    expect(result.brief).toBeTruthy();
    expect(result.brief.length).toBeGreaterThan(100);
    expect(result.sources.length).toBeGreaterThan(0);

    // Sources should have valid structure
    for (const source of result.sources) {
      expect(source.title).toBeTruthy();
      expect(source.content).toBeTruthy();
      expect(typeof source.index).toBe("number");
    }
  }, 120_000); // Research agent can take time
});
```

- [ ] **Step 4: Full pipeline smoke test**

Create `formsurf/src/forms/ai-risk-assessment/analyze.integration.test.ts`:

```typescript
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { AppLayer } from "@/lib/effect/services";
import { analyze } from "./analyze";
import { analysisReportSchema } from "./report-schema";

const HAS_SERVICES =
  (!!process.env.MISTRAL_API_KEY || !!process.env.OPENAI_API_KEY) &&
  !!process.env.CHROMA_HOST;

describe.skipIf(!HAS_SERVICES)("AI Risk Assessment analyze pipeline", () => {
  it("produces a valid AnalysisReport with sources", async () => {
    const result = await Effect.runPromise(
      analyze({
        formData: {
          systemName: "Test AI Chatbot",
          systemDescription: "A customer service chatbot using LLMs",
          systemPurpose: "Customer support automation",
          riskCategory: "limited",
          dataTypes: ["text", "personal-data"],
          usesPersonalData: true,
          hasHumanOversight: true,
          transparencyMeasures: "Users are informed they are talking to AI",
        },
        prompt:
          "## Form Submission Data\n\nSystem Name: Test AI Chatbot\nDescription: A customer service chatbot using LLMs\nRisk Category: Limited\nUses Personal Data: Yes",
        locale: "en",
        knowledgeCollection: "ai-risk-assessment-docs",
      }).pipe(Effect.provide(AppLayer)),
    );

    // Validate report structure
    const parsed = analysisReportSchema.safeParse(result.report);
    expect(parsed.success).toBe(true);

    // Validate sources
    expect(result.sources.length).toBeGreaterThan(0);

    // Validate key report properties
    expect(result.report.executiveSummary.overallScore).toBeGreaterThanOrEqual(0);
    expect(result.report.executiveSummary.overallScore).toBeLessThanOrEqual(100);
    expect(result.report.riskAssessment.identifiedRisks.length).toBeGreaterThan(0);
    expect(result.report.metadata.aiSystemName).toBeTruthy();
  }, 300_000); // Full pipeline can take several minutes
});
```

- [ ] **Step 5: Add test:integration script to package.json**

In `formsurf/package.json`, add to the `scripts` section:

```json
"test:integration": "vitest run --testPathPattern='.integration.test.'"
```

- [ ] **Step 6: Run unit tests to ensure nothing is broken**

Run: `cd formsurf && pnpm test`
Expected: All existing tests pass.

- [ ] **Step 7: Commit**

```bash
git add formsurf/src/lib/effect/services/RetrievalService.integration.test.ts formsurf/src/lib/effect/services/GenerationService.integration.test.ts formsurf/src/lib/ai/agents/research-agent.integration.test.ts formsurf/src/forms/ai-risk-assessment/analyze.integration.test.ts formsurf/package.json
git commit -m "test(analysis): add integration tests for retrieval, generation, research agent, and full pipeline"
```

---

## Task 13: Final cleanup and verification

**Files:**
- Various — check for dead imports and references

- [ ] **Step 1: Search for remaining references to removed code**

Run:
```bash
cd formsurf && grep -r "generateAnalysisObject\|AnalysisToolRegistry\|AnalysisToolName\|GenerateAnalysisParams\|GenerateAnalysisResult" src/ --include="*.ts" --include="*.tsx" -l
```

Expected: No results (or only the new `analysis-types.ts` if type names overlap). Fix any remaining references.

- [ ] **Step 2: Check for unused imports of old searchKnowledge tool**

The `searchKnowledge` tool in `src/lib/ai/tools/searchKnowledge/` is still used by chat (via `ToolRegistry`). It should NOT be deleted. Verify it's still wired for chat:

Run: `cd formsurf && grep -r "searchKnowledge" src/lib/effect/services/ToolRegistry.ts`
Expected: Still imported and used.

- [ ] **Step 3: Run full typecheck**

Run: `cd formsurf && pnpm tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Run linter**

Run: `cd formsurf && pnpm biome check src/`
Expected: No new errors

- [ ] **Step 5: Run unit tests**

Run: `cd formsurf && pnpm test`
Expected: All tests pass

- [ ] **Step 6: Final commit**

```bash
git add -A
git commit -m "chore(analysis): final cleanup after analysis generation overhaul"
```
