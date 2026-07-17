import { beforeEach, describe, expect, it, vi } from "vitest";

import { extractText } from "./extract-text";

// Mock officeparser: pdfjs-dist v6 (via officeparser v7) fails to set up its
// worker under vite's ESM loader ("Only URLs with a scheme in: file and data
// are supported… Received protocol 'https:'"). Real Node runtime parses fine
// (verified), so this is a test-env limitation, not a runtime break.
vi.mock("officeparser", () => ({
  parseOffice: vi.fn(async () => ({
    to: vi.fn(async () => ({
      value: "Hello PDF World (from mocked officeparser)",
      messages: [],
    })),
  })),
}));

describe("extractText", () => {
  beforeEach(() => vi.clearAllMocks());

  it("extracts text from application/pdf via officeparser", async () => {
    const fakeBuffer = new Uint8Array();
    const text = await extractText(fakeBuffer, "application/pdf");
    expect(text).toBe("Hello PDF World (from mocked officeparser)");
  });

  it("extracts text from a plain text buffer without invoking the parser", async () => {
    const buffer = new TextEncoder().encode("simple text content");
    const text = await extractText(buffer, "text/plain");
    expect(text).toBe("simple text content");
  });
});
