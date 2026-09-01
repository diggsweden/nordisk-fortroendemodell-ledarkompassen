/**
 * Citation utilities for resolving report citations to source documents.
 *
 * Citations in the report reference sources by index. These utilities
 * correlate those indexes with the actual SourceDocument objects from
 * the searchKnowledge tool results.
 */

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import type { Citation, ComplianceArea } from "./report-schema";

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

// =============================================================================
// Per-area source attribution
// =============================================================================

/** One entry per source document, for a grouped source list. */
export type ReferenceEntry = {
  readonly docKey: string;
  readonly title: string;
  readonly link: string | null;
  readonly chunkCount: number;
};

/**
 * Collapse chunks into one entry per source document, packed order preserved.
 *
 * The references section lists a row per retrieved chunk on purpose (the
 * `[§N]` markers address chunks). Per-area attribution is about documents,
 * so it groups instead — several chunks of the AI Act are one source.
 */
export function getReferenceEntries(
  sources: readonly SourceDocument[],
): ReferenceEntry[] {
  const entries = new Map<string, ReferenceEntry>();

  for (const source of sources) {
    const docKey = source.mediaType === "file" ? source.filename : source.url;
    const existing = entries.get(docKey);
    if (existing) {
      entries.set(docKey, { ...existing, chunkCount: existing.chunkCount + 1 });
      continue;
    }
    entries.set(docKey, {
      docKey,
      title: source.title,
      link: source.mediaType === "url" ? source.url : null,
      chunkCount: 1,
    });
  }

  return [...entries.values()];
}

/**
 * Source indexes a report section leans on.
 *
 * This pipeline carries citations two ways: inline `[§N]` markers inside the
 * generated prose (current) and the structured `citations` arrays of the 1.x
 * schema (stored reports). Read both — the union is what fed the section.
 */
export function getSectionSourceIndexes(section: unknown): Set<number> {
  const indexes = new Set<number>();

  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      for (const match of value.matchAll(/§(\d+)/g)) {
        indexes.add(Number(match[1]));
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (value !== null && typeof value === "object") {
      const citations = (value as { citations?: unknown }).citations;
      if (Array.isArray(citations)) {
        for (const citation of citations as Citation[]) {
          for (const index of citation.indexes ?? []) indexes.add(index);
        }
      }
      for (const child of Object.values(value as Record<string, unknown>)) {
        walk(child);
      }
    }
  };

  walk(section);
  return indexes;
}

/**
 * Source documents that fed one compliance area, grouped per document.
 *
 * `null` = attribution impossible (nothing was retrieved for this report) —
 * render nothing. `[]` = attributable but nothing fed this area — render the
 * explicit empty state; thin coverage must stay visible rather than hidden.
 */
export function getAreaSourceEntries(
  sources: readonly SourceDocument[],
  area: ComplianceArea,
): ReferenceEntry[] | null {
  if (sources.length === 0) return null;
  const indexes = getSectionSourceIndexes(area);
  return getReferenceEntries(sources.filter((s) => indexes.has(s.index)));
}
