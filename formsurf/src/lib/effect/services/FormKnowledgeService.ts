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

import * as fs from "node:fs";
import * as path from "node:path";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import type { Metadata } from "chromadb";
import { Effect } from "effect";
import matter from "gray-matter";

import { getForms } from "@/forms";
import type { Form } from "@/forms/types";
import { getKnowledgeCollection } from "@/forms/types";
import {
  ChromaConnectionError,
  ChromaIngestError,
  ChromaQueryError,
  NotFoundError,
} from "../errors";
import { ChromaProvider } from "./ChromaProvider";

// =============================================================================
// Configuration
// =============================================================================

const FORMS_DIR = path.resolve(process.cwd(), "src/forms");

const textSplitter = new RecursiveCharacterTextSplitter();

// =============================================================================
// Types
// =============================================================================

/**
 * Metadata stored with each knowledge document chunk.
 */

export type KnowledgeMetadata = Metadata & {
  readonly filename: string;
  /** Chunk index within the document */
  readonly chunk_index: string;
  /** Total number of chunks in the document */
  readonly total_chunks: string;
  /** Document title (required in frontmatter) */
  readonly title: string;
} & ({ url: string } | { url?: never });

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
  /** Title (required in frontmatter) */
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
 * A source document returned from knowledge search.
 * Discriminated union: either a linkable URL or a file reference.
 */
export type SourceDocument = {
  readonly content: string;
  readonly title: string;
  readonly relevance?: number;
} & (
  | { readonly mediaType: "url"; readonly url: string }
  | { readonly mediaType: "file"; readonly filename: string }
);

/**
 * Search result from knowledge base.
 */
export interface SearchResult {
  readonly query: string;
  readonly collection: string;
  readonly documents: ReadonlyArray<SourceDocument>;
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
  readonly results: ReadonlyArray<
    IngestResult | { formId: string; error: string }
  >;
}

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
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16).padStart(8, "0");
}

/**
 * Parse a markdown file and extract frontmatter, content, and title.
 *
 * Title is required in frontmatter. Returns null if missing (logs warning).
 */
function parseKnowledgeFile(
  rawContent: string,
  filename: string,
): { content: string; title: string; url: string | null } | null {
  const { data, content } = matter(rawContent);
  const frontmatter = data as KnowledgeFrontmatter;

  if (!frontmatter.title) {
    console.warn(
      `[FormKnowledgeService] Skipping ${filename}: missing required 'title' in frontmatter`,
    );
    return null;
  }

  return {
    content,
    title: frontmatter.title,
    url: frontmatter.url ?? null,
  };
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
    if (
      !entry.isDirectory() ||
      entry.name.startsWith("_") ||
      entry.name.startsWith(".")
    ) {
      continue;
    }

    const formTsPath = path.join(FORMS_DIR, entry.name, "form.ts");
    if (!fs.existsSync(formTsPath)) continue;

    const content = fs.readFileSync(formTsPath, "utf-8");
    if (new RegExp(`id:\\s*['"]${formId}['"]`).test(content)) {
      return entry.name;
    }
  }

  return undefined;
}

/**
 * Load knowledge files from a form's knowledge directory.
 * Files without required frontmatter title are skipped (with warning).
 */
function loadKnowledgeFilesSync(
  formId: string,
  dirName: string,
): KnowledgeFile[] {
  const knowledgeDir = path.join(FORMS_DIR, dirName, "knowledge");

  if (!fs.existsSync(knowledgeDir)) {
    return [];
  }

  const files = fs.readdirSync(knowledgeDir).filter((f) => f.endsWith(".md"));

  const knowledgeFiles: KnowledgeFile[] = [];

  for (const filename of files) {
    const filePath = path.join(knowledgeDir, filename);
    const rawContent = fs.readFileSync(filePath, "utf-8");
    const parsed = parseKnowledgeFile(rawContent, filename);

    if (parsed === null) {
      // File was skipped (missing title), warning already logged
      continue;
    }

    knowledgeFiles.push({
      formId,
      filePath,
      filename,
      content: parsed.content,
      title: parsed.title,
      url: parsed.url,
    });
  }

  return knowledgeFiles;
}

// =============================================================================
// FormKnowledgeService
// =============================================================================

const MIN_RELEVANCE = 0.3;

/**
 * Service for RAG knowledge base operations.
 *
 * Dependencies:
 * - ChromaProvider: For ChromaDB client and embeddings
 */
export class FormKnowledgeService extends Effect.Service<FormKnowledgeService>()(
  "FormKnowledgeService",
  {
    dependencies: [ChromaProvider.Default],
    effect: Effect.gen(function* () {
      const { client, embeddingFunction } = yield* ChromaProvider;

      // =========================================================================
      // Service Implementation
      // =========================================================================

      const getKnowledgeFiles = (
        formId: string,
      ): Effect.Effect<KnowledgeFile[], NotFoundError> =>
        Effect.gen(function* () {
          const dirName = findFormDirectory(formId);
          if (!dirName) {
            return yield* new NotFoundError({ resource: "Form", id: formId });
          }

          return loadKnowledgeFilesSync(formId, dirName);
        });

      const ingestFormKnowledge = (formId: string) =>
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
            try: () =>
              client.getOrCreateCollection({
                name: collectionName,
                embeddingFunction,
              }),
            catch: (cause) =>
              new ChromaConnectionError({ url: "ChromaDB", cause }),
          });

          // Process each file
          let totalChunks = 0;

          for (const file of files) {
            // Split content into chunks
            const chunks = yield* Effect.promise(() =>
              textSplitter.splitText(file.content),
            );

            if (chunks.length === 0) continue;

            // Generate IDs and metadata
            const ids: string[] = [];
            const documents: string[] = [];
            const metadatas: KnowledgeMetadata[] = [];

            for (let i = 0; i < chunks.length; i++) {
              ids.push(`${hashString(file.filePath)}-${String(i)}`);
              documents.push(chunks[i]);
              metadatas.push({
                filename: file.filename,
                title: file.title,
                chunk_index: String(i),
                total_chunks: String(chunks.length),
                ...(file.url && { url: file.url }),
              });
            }

            // Delete existing chunks for this source file (orphan cleanup)
            yield* Effect.tryPromise({
              try: () =>
                collection.delete({ where: { filename: file.filename } }),
              catch: (cause) =>
                new ChromaIngestError({
                  collection: collectionName,
                  documentCount: chunks.length,
                  cause,
                }),
            });

            // Add new chunks
            yield* Effect.tryPromise({
              try: () => collection.add({ ids, documents, metadatas }),
              catch: (cause) =>
                new ChromaIngestError({
                  collection: collectionName,
                  documentCount: chunks.length,
                  cause,
                }),
            });

            totalChunks += chunks.length;
          }

          yield* Effect.log(
            `FormKnowledgeService: ingested ${String(totalChunks)} chunks from ${String(files.length)} files into "${collectionName}"`,
          );

          return {
            formId,
            collection: collectionName,
            chunkCount: totalChunks,
            fileCount: files.length,
          };
        }).pipe(
          Effect.withSpan("formKnowledge.ingestFormKnowledge", {
            attributes: { formId },
          }),
        );

      const ingestAllForms = (): Effect.Effect<IngestSummary> =>
        Effect.gen(function* () {
          const forms: Form[] = getForms();
          const results: Array<
            IngestResult | { formId: string; error: string }
          > = [];
          let succeeded = 0;
          let failed = 0;

          yield* Effect.log(
            `FormKnowledgeService: processing ${String(forms.length)} form(s)`,
          );

          for (const form of forms) {
            const result = yield* ingestFormKnowledge(form.id).pipe(
              Effect.map(
                (r): IngestResult | { formId: string; error: string } => r,
              ),
              Effect.tapError((error) =>
                Effect.logError("FormKnowledgeService: ingestion failed", {
                  formId: form.id,
                  error: error._tag,
                  cause: "cause" in error ? error.cause : undefined,
                }),
              ),
              Effect.catchAll((error) =>
                Effect.succeed({ formId: form.id, error: error._tag } as {
                  formId: string;
                  error: string;
                }),
              ),
            );

            if ("error" in result) {
              failed++;
              yield* Effect.log(
                `FormKnowledgeService: ${form.id} failed - ${result.error}`,
              );
            } else {
              succeeded++;
              yield* Effect.log(
                `FormKnowledgeService: ${form.id} - ${String(result.chunkCount)} chunks from ${String(result.fileCount)} files`,
              );
            }

            results.push(result);
          }

          return { succeeded, failed, results };
        }).pipe(Effect.withSpan("formKnowledge.ingestAllForms"));

      const searchKnowledge = (
        params: SearchKnowledgeParams,
      ): Effect.Effect<
        SearchResult,
        ChromaConnectionError | ChromaQueryError
      > =>
        Effect.gen(function* () {
          const collection = yield* Effect.tryPromise({
            try: () =>
              client.getCollection({
                name: params.collection,
                embeddingFunction,
              }),
            catch: (cause) =>
              new ChromaConnectionError({ url: "ChromaDB", cause }),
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

          const documents: SourceDocument[] = [];

          for (let i = 0; i < (results.documents[0] ?? []).length; i++) {
            const doc = results.documents[0][i];
            const metadata = metadatas[i];
            const distance = distances[i];

            // Skip documents without required metadata (shouldn't happen if ingested properly)
            if (!metadata || !metadata.title || !metadata.filename) {
              continue;
            }

            const base = {
              content: doc ?? "",
              title: metadata.title,
              relevance: distance != null ? 1 - distance : undefined,
            } as const;

            if (metadata.url) {
              documents.push({
                ...base,
                mediaType: "url" as const,
                url: metadata.url,
              });
            } else {
              documents.push({
                ...base,
                mediaType: "file" as const,
                filename: metadata.filename,
              });
            }
          }

          const relevantDocuments = documents.filter(
            (document) =>
              document.relevance !== undefined &&
              document.relevance >= MIN_RELEVANCE,
          );

          return {
            query: params.query,
            collection: params.collection,
            documents: relevantDocuments,
          };
        }).pipe(
          Effect.withSpan("formKnowledge.searchKnowledge", {
            attributes: {
              collection: params.collection,
              maxResults: params.maxResults ?? 3,
            },
          }),
        );

      const checkHealth = (): Effect.Effect<boolean> =>
        Effect.tryPromise({
          try: () => client.heartbeat().then(() => true),
          catch: () => false,
        }).pipe(
          Effect.orElseSucceed(() => false),
          Effect.withSpan("formKnowledge.checkHealth"),
        );

      return {
        getKnowledgeFiles,
        ingestFormKnowledge,
        ingestAllForms,
        searchKnowledge,
        checkHealth,
      };
    }),
  },
) {}
