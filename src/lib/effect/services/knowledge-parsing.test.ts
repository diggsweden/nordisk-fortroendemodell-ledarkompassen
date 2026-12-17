import { describe, expect, it } from "vitest";
import { computeContentHash, parseKnowledgeFile } from "./knowledge-parsing";

describe("parseKnowledgeFile", () => {
  it("reads url from `source:` frontmatter (the HCC corpus convention)", () => {
    const raw = `---\ntitle: "Blindsonemetoden | Digdir"\nsource: "https://www.digdir.no/innovasjon/blindsonemetoden/3583"\n---\nBody text.`;
    const parsed = parseKnowledgeFile(raw, "digdir-blindsonemetoden.md");
    expect(parsed?.url).toBe(
      "https://www.digdir.no/innovasjon/blindsonemetoden/3583",
    );
  });

  it("prefers `url:` over `source:` when both exist", () => {
    const raw = `---\ntitle: "T"\nurl: "https://a.example"\nsource: "https://b.example"\n---\nBody.`;
    expect(parseKnowledgeFile(raw, "t.md")?.url).toBe("https://a.example");
  });

  it("still returns null without a title", () => {
    expect(
      parseKnowledgeFile(`---\nurl: "https://a"\n---\nBody.`, "x.md"),
    ).toBeNull();
  });
});

describe("computeContentHash", () => {
  const base = { content: "Body.", title: "T", url: null, eurLexUri: null };
  it("changes when the url changes (metadata fixes must trigger reindex)", () => {
    expect(computeContentHash(base)).not.toBe(
      computeContentHash({ ...base, url: "https://a.example" }),
    );
  });
  it("is stable for identical input", () => {
    expect(computeContentHash(base)).toBe(computeContentHash({ ...base }));
  });
});
