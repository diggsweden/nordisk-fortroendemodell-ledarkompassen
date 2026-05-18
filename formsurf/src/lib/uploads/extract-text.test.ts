import { beforeEach, describe, expect, it, vi } from "vitest";

import { extractText } from "./extract-text";

// Mock officeparser to avoid pdfjs-dist CJS/ESM interop under Node <24.
vi.mock("officeparser", () => ({
  parseOffice: vi.fn(async () => ({
    toText: () => "Hello PDF World (from mocked officeparser)",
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
