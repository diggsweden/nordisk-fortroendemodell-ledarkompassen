/**
 * Knowledge ingestion script for ChromaDB.
 *
 * Reads form definitions and their knowledge files, then pushes them to
 * ChromaDB using the chromadb client with OpenAI embeddings.
 *
 * Usage:
 *   pnpm ingest
 *   CHROMA_URL=http://chroma.internal:8000 pnpm ingest
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getForms } from '../src/forms';
import { getKnowledgeCollection } from '../src/forms/types';
import { getOrCreateCollection, checkHealth } from '../src/lib/chroma/client';

// =============================================================================
// Configuration
// =============================================================================

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FORMS_DIR = path.resolve(__dirname, '../src/forms');

// =============================================================================
// Document Processing
// =============================================================================

function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16).padStart(8, '0');
}

function extractTitle(content: string): string | undefined {
  for (const line of content.split('\n')) {
    if (line.startsWith('# ')) {
      return line.slice(2).trim();
    }
  }
  return undefined;
}

function chunkDocument(content: string, chunkSize = 1000, overlap = 200): string[] {
  if (content.length <= chunkSize) {
    return [content];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < content.length) {
    let end = start + chunkSize;

    if (end < content.length) {
      const paragraphBreak = content.lastIndexOf('\n\n', end);
      if (paragraphBreak > start + chunkSize - overlap) {
        end = paragraphBreak + 2;
      }
    }

    const chunk = content.slice(start, end).trim();
    if (chunk) chunks.push(chunk);

    start = end < content.length ? end - overlap : end;
  }

  return chunks;
}

function findFormDirectory(formId: string): string | undefined {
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

function loadKnowledgeFiles(formId: string, dirName: string): {
  documents: string[];
  metadatas: Array<Record<string, string>>;
  ids: string[];
} {
  const knowledgeDir = path.join(FORMS_DIR, dirName, 'knowledge');

  if (!fs.existsSync(knowledgeDir)) {
    return { documents: [], metadatas: [], ids: [] };
  }

  const documents: string[] = [];
  const metadatas: Array<Record<string, string>> = [];
  const ids: string[] = [];

  const files = fs.readdirSync(knowledgeDir).filter(f => f.endsWith('.md'));

  for (const file of files) {
    const filePath = path.join(knowledgeDir, file);
    const content = fs.readFileSync(filePath, 'utf-8');
    const title = extractTitle(content);
    const chunks = chunkDocument(content);

    for (let i = 0; i < chunks.length; i++) {
      ids.push(`${hashString(filePath)}-${i}`);
      documents.push(chunks[i]);
      metadatas.push({
        form_id: formId,
        source: filePath,
        filename: file,
        ...(title ? { title } : {}),
        chunk_index: String(i),
        total_chunks: String(chunks.length),
      });
    }
  }

  return { documents, metadatas, ids };
}

// =============================================================================
// Main
// =============================================================================

async function main(): Promise<number> {
  console.log(`ChromaDB: ${process.env.CHROMA_URL ?? 'http://localhost:8000'}\n`);

  if (!(await checkHealth())) {
    console.error('ERROR: ChromaDB not available');
    return 1;
  }

  const forms = getForms();
  console.log(`Found ${forms.length} form(s)\n`);

  let success = 0;
  let failed = 0;

  for (const form of forms) {
    const dirName = findFormDirectory(form.id);
    if (!dirName) {
      console.log(`${form.id}: directory not found`);
      continue;
    }

    const collectionName = getKnowledgeCollection(form.id);
    const data = loadKnowledgeFiles(form.id, dirName);

    if (data.documents.length === 0) {
      console.log(`${form.id}: no knowledge files`);
      continue;
    }

    console.log(`${form.id}:`);

    try {
      const collection = await getOrCreateCollection(collectionName);
      
      await collection.upsert({
        ids: data.ids,
        documents: data.documents,
        metadatas: data.metadatas,
      });

      console.log(`  ✓ ${data.documents.length} chunks → ${collectionName}`);
      success++;
    } catch (error) {
      console.error(`  Failed:`, error);
      failed++;
    }
  }

  console.log(`\nDone: ${success} succeeded, ${failed} failed`);
  return failed > 0 ? 1 : 0;
}

main()
  .then(code => process.exit(code))
  .catch(err => {
    console.error('Error:', err);
    process.exit(1);
  });
