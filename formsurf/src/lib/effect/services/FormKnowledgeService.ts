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

/** Maximum chunks per embedding API call to avoid token limits */
const EMBEDDING_BATCH_SIZE = 20;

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
  /** Hash of source file content for change detection */
  readonly content_hash: string;
  /** EUR-Lex URI for official EU documents */
  readonly eurLexUri?: string;
} & ({ url: string } | { url?: never });

/**
 * Frontmatter fields supported in knowledge markdown files.
 */
export interface KnowledgeFrontmatter {
  /** Document title (overrides first heading detection) */
  readonly title?: string;
  /** External link to source document */
  readonly url?: string;
  /** EUR-Lex URI for official EU documents (e.g., CELEX:32024R1689) */
  readonly eurLexUri?: string;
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
  /** EUR-Lex URI for official EU documents (from frontmatter) */
  readonly eurLexUri: string | null;
}

/**
 * Search parameters for knowledge queries.
 */
export interface SearchKnowledgeParams {
  readonly query: string;
  readonly collection: string;
  readonly maxResults?: number;
  /** Locale for URL localization (e.g., EUR-Lex links) */
  readonly locale?: string;
  /** Starting index for document numbering (for multi-call citation continuity) */
  readonly startIndex?: number;
  /** Filter results to a specific source file by filename */
  readonly filename?: string;
}

/**
 * A source document returned from knowledge search.
 * Discriminated union: either a linkable URL or a file reference.
 * Includes index for citation references in analysis reports.
 */
export type SourceDocument = {
  readonly index: number;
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
  /** Number of files skipped (unchanged) */
  readonly skipped: number;
  /** Number of files reindexed (new or changed) */
  readonly reindexed: number;
  /** Number of orphaned files removed */
  readonly removed: number;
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
): {
  content: string;
  title: string;
  url: string | null;
  eurLexUri: string | null;
} | null {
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
    eurLexUri: frontmatter.eurLexUri ?? null,
  };
}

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
    offset += line.length + 1;
  }
  return headings;
}

/**
 * Build the heading hierarchy path for a given character offset.
 * Returns a string like "[Title > Section > Subsection] ".
 */
function buildHeadingPath(
  headings: Array<{ level: number; text: string; offset: number }>,
  chunkOffset: number,
): string {
  const activeHeadings: Array<{ level: number; text: string }> = [];
  for (const heading of headings) {
    if (heading.offset > chunkOffset) break;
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
      eurLexUri: parsed.eurLexUri,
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
 * - ChromaProvider: For ChromaDB client, embeddings, and provider name
 */
export class FormKnowledgeService extends Effect.Service<FormKnowledgeService>()(
  "FormKnowledgeService",
  {
    effect: Effect.gen(function* () {
      const { client, embeddingFunction, providerName } = yield* ChromaProvider;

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
        }).pipe(
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("formKnowledge.getKnowledgeFiles", {
            attributes: { formId },
          }),
        );

      /**
       * Add chunks for a single file to the collection.
       */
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
            const effectiveOffset =
              chunkOffset >= 0 ? chunkOffset : searchOffset;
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

            yield* Effect.tryPromise({
              try: () =>
                collection.add({
                  ids: ids.slice(batchStart, batchEnd),
                  documents: documents.slice(batchStart, batchEnd),
                  metadatas: metadatas.slice(batchStart, batchEnd),
                }),
              catch: (cause) =>
                new ChromaIngestError({
                  collection: collectionName,
                  documentCount: batchEnd - batchStart,
                  cause,
                }),
            });
          }

          return rawChunks.length;
        });

      const ingestFormKnowledge = (formId: string) =>
        Effect.gen(function* () {
          const files = yield* getKnowledgeFiles(formId);
          const collectionName = getKnowledgeCollection(formId);

          if (files.length === 0) {
            return {
              formId,
              collection: collectionName,
              chunkCount: 0,
              fileCount: 0,
              skipped: 0,
              reindexed: 0,
              removed: 0,
            };
          }

          // Check if collection exists using listCollections (no embedding function needed)
          const collections = yield* Effect.tryPromise({
            try: () => client.listCollections(),
            catch: (cause) =>
              new ChromaConnectionError({ url: "ChromaDB", cause }),
          });
          const existingCollectionInfo = collections.find(
            (c) => c.name === collectionName,
          );

          // Check if we need full reindex (no collection or provider changed)
          const existingProvider = existingCollectionInfo?.metadata?.provider as
            | string
            | undefined;
          const needsFullReindex =
            !existingCollectionInfo || existingProvider !== providerName;

          if (needsFullReindex) {
            // Delete existing collection if it exists
            if (existingCollectionInfo) {
              yield* Effect.tryPromise({
                try: () => client.deleteCollection({ name: collectionName }),
                catch: () => undefined,
              }).pipe(Effect.ignore);

              yield* Effect.log(
                `FormKnowledgeService: provider changed (${existingProvider ?? "none"} -> ${providerName}), full reindex`,
              );
            }

            // Create fresh collection with provider metadata
            const collection = yield* Effect.tryPromise({
              try: () =>
                client.createCollection({
                  name: collectionName,
                  embeddingFunction,
                  metadata: { provider: providerName },
                }),
              catch: (cause) =>
                new ChromaConnectionError({ url: "ChromaDB", cause }),
            });

            // Index all files
            let totalChunks = 0;
            for (const file of files) {
              const contentHash = hashString(file.content);
              const chunks = yield* addFileChunks(
                file,
                contentHash,
                collection,
                collectionName,
              );
              totalChunks += chunks;
            }

            return {
              formId,
              collection: collectionName,
              chunkCount: totalChunks,
              fileCount: files.length,
              skipped: 0,
              reindexed: files.length,
              removed: 0,
            };
          }

          // Incremental update: same provider, check content hashes
          // Now we need the actual collection with embedding function
          const collection = yield* Effect.tryPromise({
            try: () =>
              client.getCollection({
                name: collectionName,
                embeddingFunction,
              }),
            catch: (cause) =>
              new ChromaConnectionError({ url: "ChromaDB", cause }),
          });

          // Get existing chunks to check content hashes
          const existingChunks = yield* Effect.tryPromise({
            try: () =>
              collection.get({
                include: ["metadatas"],
              }),
            catch: (cause) =>
              new ChromaConnectionError({ url: "ChromaDB", cause }),
          });

          // Build map of filename -> content_hash (from first chunk of each file)
          const existingHashes = new Map<string, string>();
          const existingChunkCounts = new Map<string, number>();
          for (const meta of existingChunks.metadatas) {
            const m = meta as KnowledgeMetadata | null;
            if (m?.filename && m.content_hash) {
              if (!existingHashes.has(m.filename)) {
                existingHashes.set(m.filename, m.content_hash);
              }
              existingChunkCounts.set(
                m.filename,
                (existingChunkCounts.get(m.filename) ?? 0) + 1,
              );
            }
          }

          const currentFilenames = new Set(files.map((f) => f.filename));
          let totalChunks = 0;
          let skipped = 0;
          let reindexed = 0;
          let removed = 0;

          // Process each current file
          for (const file of files) {
            const contentHash = hashString(file.content);
            const existingHash = existingHashes.get(file.filename);

            if (existingHash === contentHash) {
              // Unchanged - skip
              totalChunks += existingChunkCounts.get(file.filename) ?? 0;
              skipped++;
              continue;
            }

            // Changed or new - delete old chunks if they exist
            if (existingHash) {
              yield* Effect.tryPromise({
                try: () =>
                  collection.delete({
                    where: { filename: file.filename },
                  }),
                catch: () => undefined,
              }).pipe(Effect.ignore);
            }

            // Add new chunks
            const chunks = yield* addFileChunks(
              file,
              contentHash,
              collection,
              collectionName,
            );
            totalChunks += chunks;
            reindexed++;
          }

          // Remove orphaned files (deleted from disk)
          for (const [filename] of existingHashes) {
            if (!currentFilenames.has(filename)) {
              yield* Effect.tryPromise({
                try: () =>
                  collection.delete({
                    where: { filename },
                  }),
                catch: () => undefined,
              }).pipe(Effect.ignore);
              removed++;
            }
          }

          return {
            formId,
            collection: collectionName,
            chunkCount: totalChunks,
            fileCount: files.length,
            skipped,
            reindexed,
            removed,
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
              Effect.tapError((error) => Effect.logError(error)),
              Effect.catchAll((error) =>
                Effect.succeed({
                  formId: form.id,
                  error: error?._tag ?? "Unknown",
                } as {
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
                `FormKnowledgeService: ${form.id} - ${String(result.chunkCount)} chunks, skipped ${String(result.skipped)}, reindexed ${String(result.reindexed)}, removed ${String(result.removed)}`,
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

          const maxResults = Math.min(params.maxResults ?? 5, 10);

          const results = yield* Effect.tryPromise({
            try: () =>
              collection.query<KnowledgeMetadata>({
                queryTexts: [params.query],
                nResults: maxResults,
                ...(params.filename && {
                  where: { filename: params.filename },
                }),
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

            // Compute index with offset for multi-call citation continuity
            const computedIndex = (params.startIndex ?? 0) + i;

            const base = {
              index: computedIndex,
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
            } else if (metadata.eurLexUri) {
              // Build EUR-Lex URL from URI and locale
              const eurLexLocale = (params.locale ?? "en").toUpperCase();
              const eurLexUrl = `https://eur-lex.europa.eu/legal-content/${eurLexLocale}/TXT/?uri=${encodeURIComponent(metadata.eurLexUri)}`;
              documents.push({
                ...base,
                mediaType: "url" as const,
                url: eurLexUrl,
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

      return {
        getKnowledgeFiles,
        ingestFormKnowledge,
        ingestAllForms,
        searchKnowledge,
        listDocuments,
        getDocumentOutline,
        checkHealth,
      };
    }),
  },
) {}
