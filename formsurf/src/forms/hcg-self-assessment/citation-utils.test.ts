import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import {
  getAreaSourceEntries,
  getReferenceEntries,
  sourcesHaveTags,
} from "./citation-utils";

const urlChunk = (index: number): SourceDocument => ({
  index,
  content: `url chunk ${index}`,
  title: "Riktlinjer för AI-styrning",
  mediaType: "url",
  url: "https://example.gov/ai-governance",
});

const fileChunk = (index: number): SourceDocument => ({
  index,
  content: `file chunk ${index}`,
  title: "Intern vägledning.pdf",
  mediaType: "file",
  filename: "intern-vagledning.pdf",
});

const taggedUrlChunk = (
  index: number,
  tags: string[],
  url = "https://example.gov/ai-governance",
): SourceDocument & { tags: string[] } => ({
  index,
  content: `url chunk ${index}`,
  title: `Doc at ${url}`,
  mediaType: "url",
  url,
  tags,
});

describe("getReferenceEntries", () => {
  it("groups chunks into one entry per document, ordered by first appearance", () => {
    // 5 chunks total: url doc appears first (3 chunks), file doc second (2 chunks).
    const sources: SourceDocument[] = [
      urlChunk(0),
      fileChunk(1),
      urlChunk(2),
      urlChunk(3),
      fileChunk(4),
    ];

    const entries = getReferenceEntries(sources);

    expect(entries).toHaveLength(2);

    const [first, second] = entries;
    expect(first?.docKey).toBe("https://example.gov/ai-governance");
    expect(first?.title).toBe("Riktlinjer för AI-styrning");
    expect(first?.link).toBe("https://example.gov/ai-governance");
    expect(first?.chunkCount).toBe(3);

    expect(second?.docKey).toBe("intern-vagledning.pdf");
    expect(second?.title).toBe("Intern vägledning.pdf");
    expect(second?.link).toBeNull();
    expect(second?.chunkCount).toBe(2);
  });

  it("returns an empty array for empty input", () => {
    expect(getReferenceEntries([])).toEqual([]);
  });
});

describe("sourcesHaveTags", () => {
  it("narrows when every source carries a tags array", () => {
    const sources = [
      taggedUrlChunk(0, ["sections.prompt-1"]),
      taggedUrlChunk(1, []),
    ];
    expect(sourcesHaveTags(sources)).toBe(true);
  });

  it("rejects legacy sources without tags", () => {
    expect(sourcesHaveTags([urlChunk(0)])).toBe(false);
  });

  it("rejects an empty source list", () => {
    expect(sourcesHaveTags([])).toBe(false);
  });

  it("rejects a mixed list where any source lacks tags", () => {
    expect(
      sourcesHaveTags([taggedUrlChunk(0, ["sections.prompt-1"]), urlChunk(1)]),
    ).toBe(false);
  });
});

describe("getAreaSourceEntries", () => {
  it("returns entries for sources tagged with the area's principle, grouped per document", () => {
    const sources = [
      taggedUrlChunk(0, ["sections.prompt-1"], "https://example.gov/a"),
      taggedUrlChunk(1, ["sections.prompt-2"], "https://example.gov/b"),
      taggedUrlChunk(
        2,
        ["sections.prompt-1", "background"],
        "https://example.gov/a",
      ),
    ];

    const entries = getAreaSourceEntries(sources, 1);

    expect(entries).not.toBeNull();
    expect(entries).toHaveLength(1);
    expect(entries?.[0]?.docKey).toBe("https://example.gov/a");
    expect(entries?.[0]?.chunkCount).toBe(2);
  });

  it("returns an empty array when the area has no tagged sources (explicit thin-coverage state)", () => {
    const sources = [taggedUrlChunk(0, ["sections.prompt-2"])];
    expect(getAreaSourceEntries(sources, 1)).toEqual([]);
  });

  it("returns null for legacy sources without tags", () => {
    expect(getAreaSourceEntries([urlChunk(0)], 1)).toBeNull();
  });

  it("returns null for an area number with no matching principle", () => {
    const sources = [taggedUrlChunk(0, ["sections.prompt-1"])];
    expect(getAreaSourceEntries(sources, 99)).toBeNull();
  });

  it("returns null for an empty source list", () => {
    expect(getAreaSourceEntries([], 1)).toBeNull();
  });
});
