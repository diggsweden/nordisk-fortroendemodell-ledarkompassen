import { describe, expect, it } from "vitest";
import type { SourceDocument } from "./FormKnowledgeService";
import { fuseRankings, packBrief, type RankedChunk } from "./retrieval-packing";

// ---------------------------------------------------------------------------
// Fixtures shared by the packBrief tests: 4 docs (A-D), 12 chunks, 2 tags.
//
// docA (docA.md) dominates both tag lists (top score everywhere) but its
// chunks A2/A3 only rank under "compliance"; A1 ranks under both tags, which
// is what exercises the "packed once, tags merge" behavior (d).
//
// docB (docB.md) ranks ONLY under "risks" — kept isolated from "compliance"
// so its perDocCap enforcement (b) can be attributed unambiguously to the
// cap and not to a free tag-gain from the other tag's pass.
//
// docD is a `mediaType: "url"` doc (docKey is the URL, not a filename) so the
// fixture also exercises that branch of docKeyOf.
// ---------------------------------------------------------------------------

function fileDoc(letter: string, n: 1 | 2 | 3): SourceDocument {
  return {
    index: n,
    content: `Content${n}.`,
    title: `Doc ${letter}`,
    mediaType: "file",
    filename: `doc${letter}.md`,
    chunkId: `doc${letter}.md#${n - 1}`,
  };
}

function urlDoc(letter: string, n: 1 | 2 | 3): SourceDocument {
  return {
    index: n,
    content: `Content${n}.`,
    title: `Doc ${letter}`,
    mediaType: "url",
    url: `https://example.com/doc${letter}`,
    chunkId: `doc${letter}.md#${n - 1}`,
  };
}

function rc(doc: SourceDocument, fusedScore: number): RankedChunk {
  return {
    chunkId: doc.chunkId as string,
    docKey: doc.mediaType === "file" ? doc.filename : doc.url,
    fusedScore,
    doc,
  };
}

function buildRankedByTag(): Readonly<
  Record<string, ReadonlyArray<RankedChunk>>
> {
  const a1 = fileDoc("A", 1);
  const a2 = fileDoc("A", 2);
  const a3 = fileDoc("A", 3);
  const b1 = fileDoc("B", 1);
  const b2 = fileDoc("B", 2);
  const b3 = fileDoc("B", 3);
  const c1 = fileDoc("C", 1);
  const c2 = fileDoc("C", 2);
  const c3 = fileDoc("C", 3);
  const d1 = urlDoc("D", 1);
  const d2 = urlDoc("D", 2);
  const d3 = urlDoc("D", 3);

  return {
    compliance: [
      rc(a1, 0.9),
      rc(a2, 0.85),
      rc(a3, 0.8),
      rc(c1, 0.3),
      rc(d1, 0.1),
    ],
    risks: [
      rc(a1, 0.95),
      rc(b1, 0.6),
      rc(b2, 0.55),
      rc(d2, 0.45),
      rc(c2, 0.2),
      rc(b3, 0.15),
      rc(c3, 0.05),
      rc(d3, 0.02),
    ],
  };
}

describe("fuseRankings", () => {
  it("(f) ranks a chunk appearing in two lists above a single-list chunk of equal per-list rank, deduping by chunkId", () => {
    const w = fileDoc("W", 1);
    const v = fileDoc("V", 1);
    const listA: SourceDocument[] = [w];
    const listB: SourceDocument[] = [w];
    const listC: SourceDocument[] = [v];

    const result = fuseRankings([listA, listB, listC]);

    // Deduped: only 2 distinct chunks, even though W appeared twice.
    expect(result).toHaveLength(2);
    expect(result[0].chunkId).toBe("docW.md#0");
    expect(result[0].fusedScore).toBeCloseTo(1 / 61 + 1 / 61, 10);
    expect(result[1].chunkId).toBe("docV.md#0");
    expect(result[1].fusedScore).toBeCloseTo(1 / 61, 10);
    expect(result[0].fusedScore).toBeGreaterThan(result[1].fusedScore);
  });

  it("breaks ties on equal fused score by docKey ascending, then chunkId ascending", () => {
    const z = fileDoc("Z", 1); // docZ.md, rank1 in its only list
    const y = fileDoc("Y", 1); // docY.md, rank1 in its only list — same score as Z
    const result = fuseRankings([[z], [y]]);

    expect(result[0].fusedScore).toBe(result[1].fusedScore);
    // "docY.md" < "docZ.md" lexicographically.
    expect(result[0].docKey).toBe("docY.md");
    expect(result[1].docKey).toBe("docZ.md");
  });

  it("supports a custom k", () => {
    const w = fileDoc("W", 1);
    const [chunk] = fuseRankings([[w]], 10);
    expect(chunk.fusedScore).toBeCloseTo(1 / 11, 10);
  });
});

describe("packBrief", () => {
  it("(a),(c),(d),(g) packs within budget, guarantees the global diversity floor, merges a dual-tag chunk once, and reports consistent stats", () => {
    const result = packBrief({
      rankedByTag: buildRankedByTag(),
      maxChars: 130,
      perDocCap: 2,
      diversityFloor: 4,
    });

    // (a) budget never exceeded — and exactly the traced value for this fixture.
    expect(result.brief.length).toBeLessThanOrEqual(130);
    expect(result.brief.length).toBe(118);
    expect(result.brief).toBe(
      [
        "[Doc A]: Content1.",
        "[Doc B]: Content1.",
        "[Doc D]: Content2.",
        "[Doc C]: Content1.",
        "[Doc A]: Content2.",
        "[Doc B]: Content2.",
      ].join("\n\n"),
    );

    // (c) global floor: all 4 docKeys appear even though docA dominates every score.
    const docKeys = new Set(result.packed.map((p) => p.chunk.docKey));
    expect(docKeys).toEqual(
      new Set(["docA.md", "docB.md", "https://example.com/docD", "docC.md"]),
    );

    // (d) docA's chunk "docA.md#0" ranked under both tags — packed once, both tags present.
    const dual = result.packed.filter((p) => p.chunk.chunkId === "docA.md#0");
    expect(dual).toHaveLength(1);
    expect(dual[0].tags).toEqual(["risks", "compliance"]);

    // (g) stats arithmetic.
    expect(result.stats).toEqual({
      candidates: 12,
      packed: 6,
      distinctDocs: 4,
      truncatedCandidates: 6,
    });
    expect(result.stats.candidates).toBe(
      result.stats.packed + result.stats.truncatedCandidates,
    );
  });

  it("(b) enforces perDocCap per (tag, doc) independently of the budget", () => {
    const result = packBrief({
      rankedByTag: buildRankedByTag(),
      maxChars: 250, // ample — never the limiting factor in this trace
      perDocCap: 2,
      diversityFloor: 4,
    });

    // docB ranks ONLY under "risks" (never gains it for free from "compliance"),
    // so its count here is directly attributable to the cap, not a tag-gain.
    const riskyB = result.packed.filter(
      (p) => p.chunk.docKey === "docB.md" && p.tags.includes("risks"),
    );
    expect(riskyB).toHaveLength(2);

    // The 3rd, lowest-scored docB chunk under "risks" is permanently truncated.
    expect(result.packed.some((p) => p.chunk.chunkId === "docB.md#2")).toBe(
      false,
    );
    expect(result.stats.truncatedCandidates).toBe(1);
    expect(result.stats.packed).toBe(11);
  });

  it("(e) is deterministic: two calls on identical input deep-equal", () => {
    const params = {
      rankedByTag: buildRankedByTag(),
      maxChars: 130,
      perDocCap: 2,
      diversityFloor: 4,
    };
    const result1 = packBrief(params);
    const result2 = packBrief({ ...params, rankedByTag: buildRankedByTag() });
    expect(result1).toEqual(result2);
  });

  it("briefByTag contains only entries whose tags include that tag, in packed order", () => {
    const result = packBrief({
      rankedByTag: buildRankedByTag(),
      maxChars: 130,
      perDocCap: 2,
      diversityFloor: 4,
    });

    expect(result.briefByTag.compliance).toBe(
      ["[Doc A]: Content1.", "[Doc C]: Content1.", "[Doc A]: Content2."].join(
        "\n\n",
      ),
    );
    expect(result.briefByTag.risks).toBe(
      [
        "[Doc A]: Content1.",
        "[Doc B]: Content1.",
        "[Doc D]: Content2.",
        "[Doc B]: Content2.",
      ].join("\n\n"),
    );
  });
});
