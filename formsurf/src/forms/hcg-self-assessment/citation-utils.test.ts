import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { getReferenceEntries } from "./citation-utils";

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
