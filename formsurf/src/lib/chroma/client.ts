/**
 * ChromaDB client with OpenAI embeddings.
 *
 * Provides a configured ChromaDB client that uses OpenAI for embeddings.
 * Used by both the ingest script and the searchKnowledge tool.
 */

import { ChromaClient } from 'chromadb';
import { OpenAIEmbeddingFunction } from '@chroma-core/openai';

// =============================================================================
// Configuration
// =============================================================================

const CHROMA_URL = process.env.CHROMA_URL ?? 'http://localhost:8000';
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small';

// =============================================================================
// Singletons
// =============================================================================

const client = new ChromaClient({ path: CHROMA_URL });

// Uses OPENAI_API_KEY env var by default
const embeddingFunction = new OpenAIEmbeddingFunction({
  modelName: EMBEDDING_MODEL,
});

// =============================================================================
// Exports
// =============================================================================

/**
 * Get the ChromaDB client.
 */
export function getChromaClient(): ChromaClient {
  return client;
}

/**
 * Get the embedding function.
 */
export function getEmbeddingFunction(): OpenAIEmbeddingFunction {
  return embeddingFunction;
}

/**
 * Get or create a collection with the embedding function.
 */
export async function getOrCreateCollection(name: string) {
  return client.getOrCreateCollection({
    name,
    embeddingFunction,
  });
}

/**
 * Get an existing collection.
 */
export async function getCollection(name: string) {
  return client.getCollection({
    name,
    embeddingFunction,
  });
}

/**
 * Check if ChromaDB is healthy.
 */
export async function checkHealth(): Promise<boolean> {
  try {
    await client.heartbeat();
    return true;
  } catch {
    return false;
  }
}
