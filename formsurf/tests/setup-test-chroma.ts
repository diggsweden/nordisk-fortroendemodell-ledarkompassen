/**
 * Ingest test fixtures into ChromaDB for integration tests.
 *
 * Usage: node tests/setup-test-chroma.ts
 *
 * Expects ChromaDB running on CHROMA_HOST:CHROMA_PORT (defaults to localhost:8000).
 * Uses a simple default embedding function (ChromaDB's built-in) to avoid
 * needing API keys for Tier 1 tests.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { DefaultEmbeddingFunction } from "@chroma-core/default-embed";
import { ChromaClient } from "chromadb";
import matter from "gray-matter";

const CHROMA_HOST = process.env.CHROMA_HOST ?? "localhost";
const CHROMA_PORT = Number(process.env.CHROMA_PORT ?? "8000");
const FIXTURES_DIR = path.resolve(import.meta.dirname, "fixtures/knowledge");
const TEST_COLLECTION = "test-knowledge-docs";

async function main() {
  const client = new ChromaClient({
    host: CHROMA_HOST,
    port: CHROMA_PORT,
    ssl: false,
  });

  // Verify connection
  await client.heartbeat();
  console.log(`Connected to ChromaDB at ${CHROMA_HOST}:${String(CHROMA_PORT)}`);

  // Delete existing test collection if present
  const collections = await client.listCollections();
  if (collections.some((c) => c.name === TEST_COLLECTION)) {
    await client.deleteCollection({ name: TEST_COLLECTION });
    console.log(`Deleted existing collection: ${TEST_COLLECTION}`);
  }

  const embeddingFunction = new DefaultEmbeddingFunction();
  const collection = await client.createCollection({
    name: TEST_COLLECTION,
    embeddingFunction,
    metadata: { provider: "test" },
  });

  // Read and ingest fixture files
  const files = fs.readdirSync(FIXTURES_DIR).filter((f) => f.endsWith(".md"));

  let totalChunks = 0;

  for (const filename of files) {
    const rawContent = fs.readFileSync(
      path.join(FIXTURES_DIR, filename),
      "utf-8",
    );
    const { data, content } = matter(rawContent);
    const title = (data.title as string) ?? filename;
    const url = (data.url as string) ?? undefined;

    // Extract headings for contextual chunking
    const headings: Array<{
      level: number;
      text: string;
      offset: number;
    }> = [];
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

    // Simple chunking: split by double newline (paragraph-level)
    const paragraphs = content
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 20);

    let searchOffset = 0;
    for (let i = 0; i < paragraphs.length; i++) {
      const paragraph = paragraphs[i];
      const chunkOffset = content.indexOf(paragraph, searchOffset);
      const effectiveOffset = chunkOffset >= 0 ? chunkOffset : searchOffset;
      searchOffset = effectiveOffset + paragraph.length;

      // Build heading path
      const activeHeadings: Array<{ level: number; text: string }> = [];
      for (const heading of headings) {
        if (heading.offset > effectiveOffset) break;
        while (
          activeHeadings.length > 0 &&
          activeHeadings[activeHeadings.length - 1].level >= heading.level
        ) {
          activeHeadings.pop();
        }
        activeHeadings.push({ level: heading.level, text: heading.text });
      }
      const headingPath =
        activeHeadings.length > 0
          ? `[${activeHeadings.map((h) => h.text).join(" > ")}] `
          : "";

      const contextualChunk = headingPath + paragraph;

      await collection.add({
        ids: [`${filename}-${String(i)}`],
        documents: [contextualChunk],
        metadatas: [
          {
            filename,
            title,
            chunk_index: String(i),
            total_chunks: String(paragraphs.length),
            content_hash: String(paragraph.length),
            ...(url && { url }),
          },
        ],
      });
      totalChunks++;
    }

    console.log(`Ingested ${filename}: ${String(paragraphs.length)} chunks`);
  }

  console.log(
    `\nDone: ${String(files.length)} files, ${String(totalChunks)} chunks in ${TEST_COLLECTION}`,
  );
}

main().catch((error) => {
  console.error("Failed to set up test ChromaDB:", error);
  process.exit(1);
});
