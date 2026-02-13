import { describe, expect, it } from "vitest";

import { isValidUtf8 } from "./validate-text";

/** Helper to create a Uint8Array from a byte array. */
function buf(bytes: number[]): Uint8Array {
  return new Uint8Array(bytes);
}

/** Helper to create a Uint8Array from a string. */
function str(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe("isValidUtf8", () => {
  // -- Valid text --

  it("accepts plain ASCII text", () => {
    expect(isValidUtf8(str("Hello, world!"))).toBe(true);
  });

  it("accepts text with newlines and tabs", () => {
    expect(isValidUtf8(str("line 1\nline 2\ttab"))).toBe(true);
  });

  it("accepts text with carriage returns", () => {
    expect(isValidUtf8(str("windows\r\nline endings"))).toBe(true);
  });

  it("accepts UTF-8 with multibyte characters", () => {
    expect(isValidUtf8(str("Héllo wörld 日本語"))).toBe(true);
  });

  it("accepts empty buffer", () => {
    expect(isValidUtf8(buf([]))).toBe(true);
  });

  it("accepts CSV content", () => {
    expect(isValidUtf8(str("name,age,city\nAlice,30,Stockholm"))).toBe(true);
  });

  it("accepts markdown content", () => {
    expect(isValidUtf8(str("# Heading\n\n- item 1\n- item 2"))).toBe(true);
  });

  it("accepts text with UTF-8 BOM", () => {
    // BOM is \xEF\xBB\xBF in UTF-8
    const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
    const text = new TextEncoder().encode("Hello");
    const combined = new Uint8Array([...bom, ...text]);
    expect(isValidUtf8(combined)).toBe(true);
  });

  // -- Binary payloads --

  it("rejects PNG header bytes", () => {
    // PNG magic: 89 50 4E 47 0D 0A 1A 0A — 0x89 is invalid UTF-8 lead byte
    expect(
      isValidUtf8(buf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe(false);
  });

  it("rejects JPEG header bytes", () => {
    // JPEG magic: FF D8 FF — 0xFF is invalid UTF-8 lead byte
    expect(isValidUtf8(buf([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]))).toBe(false);
  });

  it("rejects invalid UTF-8 sequences", () => {
    // 0xC0 0x01 is an invalid UTF-8 sequence (overlong encoding)
    expect(isValidUtf8(buf([0xc0, 0x01, 0x41, 0x42]))).toBe(false);
  });

  it("rejects lone continuation bytes", () => {
    // 0x80 is a continuation byte without a leading byte
    expect(isValidUtf8(buf([0x80, 0x41, 0x42]))).toBe(false);
  });

  it("rejects truncated multibyte sequence", () => {
    // 0xE0 expects 2 continuation bytes but only gets 1
    expect(isValidUtf8(buf([0xe0, 0xa0]))).toBe(false);
  });
});
