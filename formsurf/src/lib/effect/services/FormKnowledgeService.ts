/**
 * Form knowledge service for RAG operations.
 *
 * This service handles all knowledge-related operations for forms:
 * - Text splitting and chunking
 * - Knowledge file discovery
 * - Ingestion with orphan cleanup
 * - Semantic search
 *
 * Depends on: FormService, ChromaProvider
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

import { Context, Effect, Layer } from 'effect';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import matter from 'gray-matter';
import type { Metadata, Where } from 'chromadb';

import { getForms } from '@/forms';
import { getKnowledgeCollection } from '@/forms/types';
import type { Form } from '@/forms/types';
import {
  NotFoundError,
  ChromaConnectionError,
  ChromaQueryError,
  ChromaIngestError,
} from '../errors';
import { ChromaProvider, ChromaProviderLayer } from './ChromaProvider';

// =============================================================================
// Configuration
// =============================================================================

const FORMS_DIR = path.resolve(process.cwd(), 'src/forms');

const textSplitter = new RecursiveCharacterTextSplitter();

// =============================================================================
// Types
// =============================================================================

/**
 * Metadata stored with each knowledge document chunk.
 */
export interface KnowledgeMetadata extends Metadata {
  /** Form ID this knowledge belongs to */
  readonly form_id: string;
  /** Source file path */
  readonly source: string;
  /** Source filename */
  readonly filename: string;
  /** Document title (from frontmatter, first heading, or filename) */
  readonly title: string;
  /** External url to source document (from frontmatter) */
  readonly url: string | null;
  /** Chunk index within the document */
  readonly chunk_index: string;
  /** Total number of chunks in the document */
  readonly total_chunks: string;
}

/**
 * Frontmatter fields supported in knowledge markdown files.
 */
export interface KnowledgeFrontmatter {
  /** Document title (overrides first heading detection) */
  readonly title?: string;
  /** External link to source document */
  readonly url?: string;
}

/**
 * A knowledge file with its content and metadata.
 */
export interface KnowledgeFile {
  readonly formId: string;
  readonly filePath: string;
  readonly filename: string;
  /** Content without frontmatter */
  readonly content: string;
  /** Title from frontmatter, first heading, or filename stem */
  readonly title: string;
  /** External link to source document (from frontmatter) */
  readonly url: string | null;
}

/**
 * Search parameters for knowledge queries.
 */
export interface SearchKnowledgeParams {
  readonly query: string;
  readonly collection: string;
  readonly maxResults?: number;
}

/**
 * Search result from knowledge base.
 */
export interface SearchResult {
  readonly query: string;
  readonly collection: string;
  readonly documents: ReadonlyArray<{
    readonly content: string | null;
    readonly source?: string;
    readonly title?: string;
    readonly link?: string;
    readonly relevance?: number;
  }>;
}

/**
 * Result of ingesting knowledge for a single form.
 */
export interface IngestResult {
  readonly formId: string;
  readonly collection: string;
  readonly chunkCount: number;
  readonly fileCount: number;
}

/**
 * Summary of ingesting all forms.
 */
export interface IngestSummary {
  readonly succeeded: number;
  readonly failed: number;
  readonly results: ReadonlyArray<IngestResult | { formId: string; error: string }>;
}

// =============================================================================
// Service Interface
// =============================================================================

export interface FormKnowledgeServiceImpl {
  /**
   * Get knowledge files for a form.
   */
  readonly getKnowledgeFiles: (
    formId: string
  ) => Effect.Effect<KnowledgeFile[], NotFoundError>;

  /**
   * Ingest knowledge for a single form.
   *
   * Handles text splitting, upserting, and orphan cleanup.
   */
  readonly ingestFormKnowledge: (
    formId: string
  ) => Effect.Effect<IngestResult, NotFoundError | ChromaConnectionError | ChromaIngestError>;

  /**
   * Ingest knowledge for all registered forms.
   */
  readonly ingestAllForms: () => Effect.Effect<IngestSummary>;

  /**
   * Search the knowledge base.
   */
  readonly searchKnowledge: (
    params: SearchKnowledgeParams
  ) => Effect.Effect<SearchResult, ChromaConnectionError | ChromaQueryError>;

  /**
   * Check if ChromaDB is healthy.
   */
  readonly checkHealth: () => Effect.Effect<boolean>;
}

// =============================================================================
// FormKnowledgeService Context Tag
// =============================================================================

export class FormKnowledgeService extends Context.Tag('FormKnowledgeService')<
  FormKnowledgeService,
  FormKnowledgeServiceImpl
>() {}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Generate a deterministic hash for a string.
 */
function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16).padStart(8, '0');
}

/**
 * Extract the first H1 heading from markdown content.
 */
function extractFirstHeading(content: string): string | null {
  for (const line of content.split('\n')) {
    if (line.startsWith('# ')) {
      return line.slice(2).trim();
    }
  }
  return null;
}

/**
 * Convert filename to title (remove extension, replace hyphens/underscores with spaces).
 */
function filenameToTitle(filename: string): string {
  return filename
    .replace(/\.md$/i, '')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Parse a markdown file and extract frontmatter, content, and title.
 *
 * Title resolution order:
 * 1. frontmatter.title
 * 2. First H1 heading in content
 * 3. Filename converted to title case
 */
function parseKnowledgeFile(
  rawContent: string,
  filename: string
): { content: string; title: string; url: string | null } {
  const { data, content } = matter(rawContent);
  const frontmatter = data as KnowledgeFrontmatter;

  const title =
    frontmatter.title ??
    extractFirstHeading(content) ??
    filenameToTitle(filename);

  const url = frontmatter.url ?? null;

  return { content, title, url };
}

/**
 * Find the directory name for a form by searching for its ID in form.ts files.
 */
function findFormDirectory(formId: string): string | undefined {
  if (!fs.existsSync(FORMS_DIR)) {
    return undefined;
  }

  const entries = fs.readdirSync(FORMS_DIR, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('_') || entry.name.startsWith('.')) {
      continue;
    }

    const formTsPath = path.join(FORMS_DIR, entry.name, 'form.ts');
    if (!fs.existsSync(formTsPath)) continue;

    const content = fs.readFileSync(formTsPath, 'utf-8');
    if (new RegExp(`id:\\s*['"]${formId}['"]`).test(content)) {
      return entry.name;
    }
  }

  return undefined;
}

/**
 * Load knowledge files from a form's knowledge directory.
 */
function loadKnowledgeFilesSync(formId: string, dirName: string): KnowledgeFile[] {
  const knowledgeDir = path.join(FORMS_DIR, dirName, 'knowledge');

  if (!fs.existsSync(knowledgeDir)) {
    return [];
  }

  const files = fs.readdirSync(knowledgeDir).filter(f => f.endsWith('.md'));

  return files.map(filename => {
    const filePath = path.join(knowledgeDir, filename);
    const rawContent = fs.readFileSync(filePath, 'utf-8');
    const { content, title, url } = parseKnowledgeFile(rawContent, filename);

    return {
      formId,
      filePath,
      filename,
      content,
      title,
      url,
    };
  });
}

// =============================================================================
// FormKnowledgeService Layer
// =============================================================================

/**
 * Layer that creates FormKnowledgeService.
 *
 * Requires ChromaProvider to be provided via Layer.provide.
 */
export const FormKnowledgeServiceLive = Layer.effect(
  FormKnowledgeService,
  Effect.gen(function* () {
    const { client, embeddingFunction } = yield* ChromaProvider;

    // =========================================================================
    // Service Implementation
    // =========================================================================

    const getKnowledgeFiles = (formId: string): Effect.Effect<KnowledgeFile[], NotFoundError> =>
      Effect.gen(function* () {
        const dirName = findFormDirectory(formId);
        if (!dirName) {
          return yield* new NotFoundError({ resource: 'Form', id: formId });
        }

        return loadKnowledgeFilesSync(formId, dirName);
      });

    const ingestFormKnowledge = (
      formId: string
    ) =>
      Effect.gen(function* () {
        // Get knowledge files
        const files = yield* getKnowledgeFiles(formId);

        if (files.length === 0) {
          const result: IngestResult = {
            formId,
            collection: getKnowledgeCollection(formId),
            chunkCount: 0,
            fileCount: 0,
          };
          return result;
        }

        const collectionName = getKnowledgeCollection(formId);

        // Get or create collection
        const collection = yield* Effect.tryPromise({
          try: () => client.getOrCreateCollection({ name: collectionName, embeddingFunction }),
          catch: (cause) => new ChromaConnectionError({ url: 'ChromaDB', cause }),
        });

        // Process each file
        let totalChunks = 0;

        for (const file of files) {
          // Split content into chunks
          const chunks = yield* Effect.promise(() => textSplitter.splitText(file.content));

          if (chunks.length === 0) continue;

          // Generate IDs and metadata
          const ids: string[] = [];
          const documents: string[] = [];
          const metadatas: KnowledgeMetadata[] = [];

          for (let i = 0; i < chunks.length; i++) {
            ids.push(`${hashString(file.filePath)}-${String(i)}`);
            documents.push(chunks[i]);
            // @ts-expect-error - ChromaDB doesn't accept null/undefined.
            metadatas.push({
              form_id: formId,
              source: file.filePath,
              filename: file.filename,
              title: file.title,
              chunk_index: String(i),
              total_chunks: String(chunks.length),
              ...(file.url !== null && { url: file.url }),
            });
          }

          // Delete existing chunks for this source file (orphan cleanup)
          yield* Effect.tryPromise({
            try: () => collection.delete({ where: { source: file.filePath } as Where }),
            catch: (cause) => new ChromaIngestError({
              collection: collectionName,
              documentCount: chunks.length,
              cause,
            }),
          });

          // Add new chunks
          yield* Effect.tryPromise({
            try: () => collection.add({ ids, documents, metadatas }),
            catch: (cause) => new ChromaIngestError({
              collection: collectionName,
              documentCount: chunks.length,
              cause,
            }),
          });

          totalChunks += chunks.length;
        }

        yield* Effect.log(
          `FormKnowledgeService: ingested ${String(totalChunks)} chunks from ${String(files.length)} files into "${collectionName}"`
        );

        return {
          formId,
          collection: collectionName,
          chunkCount: totalChunks,
          fileCount: files.length,
        };
      }).pipe(
        Effect.withSpan('formKnowledge.ingestFormKnowledge', { attributes: { formId } })
      );

    const ingestAllForms = (): Effect.Effect<IngestSummary> =>
      Effect.gen(function* () {
        const forms: Form[] = getForms();
        const results: Array<IngestResult | { formId: string; error: string }> = [];
        let succeeded = 0;
        let failed = 0;

        yield* Effect.log(`FormKnowledgeService: processing ${String(forms.length)} form(s)`);

        for (const form of forms) {
          const result = yield* ingestFormKnowledge(form.id).pipe(
            Effect.map((r): IngestResult | { formId: string; error: string } => r),
            Effect.tapError((error) =>
              Effect.logError('FormKnowledgeService: ingestion failed', {
                formId: form.id,
                error: error._tag,
                cause: 'cause' in error ? error.cause : undefined,
              })
            ),
            Effect.catchAll((error) =>
              Effect.succeed({ formId: form.id, error: error._tag } as { formId: string; error: string })
            )
          );

          if ('error' in result) {
            failed++;
            yield* Effect.log(`FormKnowledgeService: ${form.id} failed - ${result.error}`);
          } else {
            succeeded++;
            yield* Effect.log(
              `FormKnowledgeService: ${form.id} - ${String(result.chunkCount)} chunks from ${String(result.fileCount)} files`
            );
          }

          results.push(result);
        }

        return { succeeded, failed, results };
      }).pipe(
        Effect.withSpan('formKnowledge.ingestAllForms')
      );

    const searchKnowledge = (
      params: SearchKnowledgeParams
    ): Effect.Effect<SearchResult, ChromaConnectionError | ChromaQueryError> =>
      Effect.gen(function* () {
        const collection = yield* Effect.tryPromise({
          try: () => client.getCollection({ name: params.collection, embeddingFunction }),
          catch: (cause) => new ChromaConnectionError({ url: 'ChromaDB', cause }),
        });

        const maxResults = Math.min(params.maxResults ?? 3, 10);

        const results = yield* Effect.tryPromise({
          try: () =>
            collection.query<KnowledgeMetadata>({
              queryTexts: [params.query],
              nResults: maxResults,
            }),
          catch: (cause) =>
            new ChromaQueryError({
              collection: params.collection,
              query: params.query,
              cause,
            }),
        });

        const metadatas = results.metadatas[0];
        const distances = results.distances[0];

        const documents = (results.documents[0] ?? []).map((doc, i) => {
          const metadata = metadatas[i];
          const distance = distances[i];
          return {
            content: doc,
            source: metadata?.source ?? undefined,
            title: metadata?.title ?? undefined,
            url: metadata?.url ?? undefined,
            relevance: distance != null ? 1 - distance : undefined,
          };
        });

        yield* Effect.log(
          `FormKnowledgeService: found ${String(documents.length)} results for "${params.query.slice(0, 50)}..."`
        );

        return {
          query: params.query,
          collection: params.collection,
          documents,
        };
      }).pipe(
        Effect.withSpan('formKnowledge.searchKnowledge', {
          attributes: {
            collection: params.collection,
            maxResults: params.maxResults ?? 3,
          },
        })
      );

    const checkHealth = (): Effect.Effect<boolean> =>
      Effect.tryPromise({
        try: () => client.heartbeat().then(() => true),
        catch: () => false,
      }).pipe(
        Effect.orElseSucceed(() => false),
        Effect.tap((healthy) =>
          Effect.log(`FormKnowledgeService: health check ${healthy ? 'ok' : 'failed'}`)
        ),
        Effect.withSpan('formKnowledge.checkHealth')
      );

    return {
      getKnowledgeFiles,
      ingestFormKnowledge,
      ingestAllForms,
      searchKnowledge,
      checkHealth,
    };
  })
);

// =============================================================================
// Composed Layer (with ChromaProvider)
// =============================================================================

/**
 * FormKnowledgeService layer with default ChromaProvider (OpenAI embeddings).
 */
export const FormKnowledgeServiceLayer = FormKnowledgeServiceLive.pipe(
  Layer.provide(ChromaProviderLayer)
);
