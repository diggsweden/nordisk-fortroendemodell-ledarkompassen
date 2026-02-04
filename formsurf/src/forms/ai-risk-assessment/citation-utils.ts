/**
 * Citation utilities for resolving report citations to source documents.
 *
 * Citations in the report reference sources by index. These utilities
 * correlate those indexes with the actual SourceDocument objects from
 * the searchKnowledge tool results.
 */

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import type { Citation } from "./report-schema";

/**
 * A resolved citation with the actual source document data.
 */
export type ResolvedCitation = {
  /** The citation reasoning explaining why this source applies */
  reasoning: string;
  /** The resolved source documents for this citation */
  sources: SourceDocument[];
};

/**
 * Resolve citation indexes to actual SourceDocument objects.
 *
 * @param citations - Array of citations with indexes and reasoning
 * @param sources - All source documents from searchKnowledge results
 * @returns Array of resolved citations with source data
 */
export function resolveCitations(
  citations: Citation[] | undefined,
  sources: SourceDocument[],
): ResolvedCitation[] {
  if (!citations || citations.length === 0) {
    return [];
  }

  return citations.map((citation) => ({
    reasoning: citation.reasoning,
    sources: citation.indexes
      .map((index) => sources.find((s) => s.index === index))
      .filter((s): s is SourceDocument => s !== undefined),
  }));
}

/**
 * Get unique source documents from multiple citations.
 * Useful for building a references section.
 *
 * @param citations - Array of citations
 * @param sources - All source documents
 * @returns Deduplicated array of source documents
 */
export function getUniqueSources(
  citations: Citation[] | undefined,
  sources: SourceDocument[],
): SourceDocument[] {
  if (!citations || citations.length === 0) {
    return [];
  }

  const allIndexes = citations.flatMap((c) => c.indexes);
  const uniqueIndexes = [...new Set(allIndexes)];

  return uniqueIndexes
    .map((index) => sources.find((s) => s.index === index))
    .filter((s): s is SourceDocument => s !== undefined);
}

/**
 * Collect all citations from the report for a global references section.
 *
 * @param sources - All source documents
 * @returns Sources sorted by index for reference listing
 */
export function getAllSourcesForReferences(
  sources: SourceDocument[],
): SourceDocument[] {
  return [...sources].sort((a, b) => a.index - b.index);
}

/**
 * Format a source for display.
 *
 * @param source - The source document
 * @returns Formatted display object
 */
export function formatSource(source: SourceDocument): {
  title: string;
  link: string | null;
  type: "url" | "file";
} {
  if (source.mediaType === "url") {
    return {
      title: source.title,
      link: source.url,
      type: "url",
    };
  }
  return {
    title: source.title,
    link: null,
    type: "file",
  };
}
