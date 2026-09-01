import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";

import {
  getAreaSourceEntries,
  getReferenceEntries,
  getSectionSourceIndexes,
} from "./citation-utils";
import type { ComplianceArea } from "./report-schema";

const urlSource = (index: number, url: string): SourceDocument => ({
  index,
  content: `chunk ${index}`,
  title: `Doc ${index}`,
  mediaType: "url",
  url,
});

const fileSource = (index: number, filename: string): SourceDocument => ({
  index,
  content: `chunk ${index}`,
  title: `File ${index}`,
  mediaType: "file",
  filename,
});

const area = (overrides: Partial<ComplianceArea> = {}): ComplianceArea => ({
  area: "Data Protection",
  score: 50,
  status: "partial",
  riskLevel: "medium",
  summary: "A summary.",
  keyFindings: [],
  recommendations: [],
  regulatoryReferences: [],
  ...overrides,
});

describe("getReferenceEntries", () => {
  it("collapses chunks of one document into a single entry", () => {
    const entries = getReferenceEntries([
      urlSource(0, "https://example.gov/a"),
      urlSource(1, "https://example.gov/a"),
      urlSource(2, "https://example.gov/b"),
    ]);

    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      title: "Doc 0",
      link: "https://example.gov/a",
      chunkCount: 2,
    });
  });

  it("keys file sources by filename and leaves them unlinked", () => {
    const entries = getReferenceEntries([
      fileSource(0, "ai-act.md"),
      fileSource(1, "ai-act.md"),
    ]);

    expect(entries).toEqual([
      { docKey: "ai-act.md", title: "File 0", link: null, chunkCount: 2 },
    ]);
  });
});

describe("getSectionSourceIndexes", () => {
  it("reads inline [§N] markers from every string in the section", () => {
    const indexes = getSectionSourceIndexes(
      area({
        summary: "Cited in prose [§3].",
        keyFindings: ["A finding [§0, §12]"],
      }),
    );

    expect([...indexes].sort((a, b) => a - b)).toEqual([0, 3, 12]);
  });

  it("reads the structured citations of stored 1.x reports", () => {
    const indexes = getSectionSourceIndexes(
      area({ citations: [{ indexes: [4, 5], reasoning: "Because." }] }),
    );

    expect([...indexes].sort((a, b) => a - b)).toEqual([4, 5]);
  });
});

describe("getAreaSourceEntries", () => {
  it("returns null when the report retrieved nothing to attribute", () => {
    expect(
      getAreaSourceEntries([], area({ summary: "Cited [§0]." })),
    ).toBeNull();
  });

  it("returns an empty list when nothing fed this area", () => {
    expect(
      getAreaSourceEntries([urlSource(0, "https://example.gov/a")], area()),
    ).toEqual([]);
  });

  it("returns only the documents the area cites, grouped", () => {
    const entries = getAreaSourceEntries(
      [
        urlSource(0, "https://example.gov/a"),
        urlSource(1, "https://example.gov/a"),
        urlSource(2, "https://example.gov/b"),
      ],
      area({ summary: "Cites [§0] and [§1]." }),
    );

    expect(entries).toHaveLength(1);
    expect(entries?.[0]?.link).toBe("https://example.gov/a");
  });
});
