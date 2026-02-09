// Tests ported from livekit/agents-js PR #841 (vitest → node:test).
import assert from "node:assert";
import { describe, it } from "node:test";
import { filterEmoji, filterMarkdown } from "./tts-transforms.ts";

async function applyTransform(
  transform: (text: ReadableStream<string>) => ReadableStream<string>,
  input: string,
): Promise<string> {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(input);
      controller.close();
    },
  });

  const result = transform(stream);
  const reader = result.getReader();
  let output = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    output += value;
  }
  return output;
}

describe("filterMarkdown", () => {
  it("should remove headers", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "# Header\n## Subheader\n",
    );
    assert.strictEqual(result, "Header\nSubheader\n");
  });

  it("should remove bold asterisks", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "This is **bold** text",
    );
    assert.strictEqual(result, "This is bold text");
  });

  it("should remove italic asterisks", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "This is *italic* text",
    );
    assert.strictEqual(result, "This is italic text");
  });

  it("should remove bold underscores", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "This is __bold__ text",
    );
    assert.strictEqual(result, "This is bold text");
  });

  it("should remove italic underscores", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "This is _italic_ text",
    );
    assert.strictEqual(result, "This is italic text");
  });

  it("should remove inline code", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "Use `console.log()` function",
    );
    assert.strictEqual(result, "Use console.log() function");
  });

  it("should remove code blocks", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "```javascript\ncode\n```",
    );
    assert.strictEqual(result, "\ncode\n");
  });

  it("should extract link text", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "Click [here](https://example.com)",
    );
    assert.strictEqual(result, "Click here");
  });

  it("should extract image alt text", async () => {
    const result = await applyTransform(filterMarkdown, "![Logo](logo.png)");
    assert.strictEqual(result, "Logo");
  });

  it("should remove list markers", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "- Item 1\n* Item 2\n+ Item 3\n",
    );
    assert.strictEqual(result, "Item 1\nItem 2\nItem 3\n");
  });

  it("should remove block quotes", async () => {
    const result = await applyTransform(filterMarkdown, "> Quote\n");
    assert.strictEqual(result, "Quote\n");
  });

  it("should remove strikethrough", async () => {
    const result = await applyTransform(
      filterMarkdown,
      "This is ~~crossed~~ text",
    );
    assert.strictEqual(result, "This is  text");
  });

  it("should handle complex mixed markdown", async () => {
    const input =
      "# Title\n\nThis is **bold** and *italic* with `code` and [link](url).";
    const result = await applyTransform(filterMarkdown, input);
    assert.ok(!result.includes("**"));
    assert.ok(!result.includes("`"));
    assert.ok(!result.includes("["));
    assert.ok(!result.includes("]"));
    assert.ok(result.includes("Title"));
    assert.ok(result.includes("bold"));
    assert.ok(result.includes("italic"));
    assert.ok(result.includes("code"));
    assert.ok(result.includes("link"));
  });
});

describe("filterEmoji", () => {
  it("should remove emoji", async () => {
    const result = await applyTransform(
      filterEmoji,
      "Hello \u{1F44B} World \u{1F30D}",
    );
    assert.strictEqual(result, "Hello  World ");
  });

  it("should remove multiple emoji types", async () => {
    const result = await applyTransform(
      filterEmoji,
      "Party \u{1F389}\u{1F38A}\u{1F388}",
    );
    assert.strictEqual(result, "Party ");
  });

  it("should preserve text without emoji", async () => {
    const result = await applyTransform(filterEmoji, "Hello World");
    assert.strictEqual(result, "Hello World");
  });
});
