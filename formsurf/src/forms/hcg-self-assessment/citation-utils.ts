/**
 * Source document utilities for the HCG report references section.
 *
 * Groups retrieved chunks into one entry per source document for the
 * "Further Reading" section of the report — the report must not show
 * a row per retrieved chunk.
 */

import type { ConsumedSource } from "@/lib/effect/services/analysis-types";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { HCG_PRINCIPLES } from "./query-planner";

export type ReferenceEntry = {
  readonly docKey: string;
  readonly title: string;
  readonly link: string | null;
  readonly chunkCount: number;
};

/** One entry per document, packed order preserved, link from url-typed sources. */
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
 * Narrows stored sources to PR #4's tagged shape. Reports stored before
 * tagged retrieval shipped have plain SourceDocuments — callers must
 * degrade gracefully (omit per-area attribution) when this returns false.
 */
export function sourcesHaveTags(
  sources: readonly SourceDocument[],
): sources is readonly ConsumedSource[] {
  return (
    sources.length > 0 &&
    sources.every((source) =>
      Array.isArray((source as { tags?: unknown }).tags),
    )
  );
}

/**
 * Reference entries for the sources that fed one area's brief.
 *
 * `null` = attribution impossible (legacy report, no sources, or unknown
 * area) — render nothing. `[]` = attributable but nothing fed this area —
 * render the explicit empty state; thin coverage must stay visible.
 */
export function getAreaSourceEntries(
  sources: readonly SourceDocument[],
  areaNumber: number,
): ReferenceEntry[] | null {
  const tag = HCG_PRINCIPLES.find((p) => p.number === areaNumber)?.tag;
  if (!tag || !sourcesHaveTags(sources)) return null;
  return getReferenceEntries(
    sources.filter((source) => source.tags.includes(tag)),
  );
}
