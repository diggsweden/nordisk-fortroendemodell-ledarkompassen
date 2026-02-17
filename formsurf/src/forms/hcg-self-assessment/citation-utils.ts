/**
 * Citation utilities for resolving HCG report citations to source documents.
 *
 * Citations in the report reference sources by index. These utilities
 * correlate those indexes with the actual SourceDocument objects from
 * the searchKnowledge tool results.
 */

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import type { Citation } from "./report-schema";

export type ResolvedCitation = {
  reasoning: string;
  sources: SourceDocument[];
};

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

export function getAllSourcesForReferences(
  sources: SourceDocument[],
): SourceDocument[] {
  const seen = new Map<number, SourceDocument>();
  for (const source of sources) {
    if (!seen.has(source.index)) {
      seen.set(source.index, source);
    }
  }
  return [...seen.values()].sort((a, b) => a.index - b.index);
}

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
