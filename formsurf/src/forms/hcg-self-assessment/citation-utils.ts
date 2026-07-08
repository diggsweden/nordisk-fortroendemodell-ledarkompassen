/**
 * Source document utilities for the HCG report references section.
 *
 * Deduplicates and formats source documents from RAG retrieval
 * for the "Further Reading" section of the report.
 */

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";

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
