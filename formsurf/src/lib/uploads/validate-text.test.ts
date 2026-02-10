import { describe, expect, it } from "vitest";

import { isLikelyText } from "./validate-text";

/** Helper to create an ArrayBuffer from a byte array. */
function buf(bytes: number[]): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

/** Helper to create an ArrayBuffer from a string. */
function str(text: string): ArrayBuffer {
  return new TextEncoder().encode(text).buffer;
}

describe("isLikelyText", () => {
  // -- Valid text --

  it("accepts plain ASCII text", () => {
    expect(isLikelyText(str("Hello, world!"))).toBe(true);
  });

  it("accepts text with newlines and tabs", () => {
    expect(isLikelyText(str("line 1\nline 2\ttab"))).toBe(true);
  });

  it("accepts text with carriage returns", () => {
    expect(isLikelyText(str("windows\r\nline endings"))).toBe(true);
  });

  it("accepts UTF-8 with multibyte characters", () => {
    expect(isLikelyText(str("Héllo wörld 日本語"))).toBe(true);
  });

  it("accepts empty buffer", () => {
    expect(isLikelyText(buf([]))).toBe(true);
  });

  it("accepts CSV content", () => {
    expect(isLikelyText(str("name,age,city\nAlice,30,Stockholm"))).toBe(true);
  });

  it("accepts markdown content", () => {
    expect(isLikelyText(str("# Heading\n\n- item 1\n- item 2"))).toBe(true);
  });

  it("accepts text with UTF-8 BOM", () => {
    // BOM is \xEF\xBB\xBF in UTF-8
    const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
    const text = new TextEncoder().encode("Hello");
    const combined = new Uint8Array([...bom, ...text]);
    expect(isLikelyText(combined.buffer)).toBe(true);
  });

  // -- Binary payloads --

  it("rejects buffer with null bytes", () => {
    expect(isLikelyText(buf([0x48, 0x65, 0x00, 0x6c, 0x6f]))).toBe(false);
  });

  it("rejects PNG header bytes", () => {
    // PNG magic: 89 50 4E 47 0D 0A 1A 0A
    expect(
      isLikelyText(buf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe(false);
  });

  it("rejects JPEG header bytes", () => {
    // JPEG magic: FF D8 FF
    expect(isLikelyText(buf([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]))).toBe(false);
  });

  it("rejects PDF header bytes", () => {
    expect(isLikelyText(str("%PDF-1.4\x00some binary content"))).toBe(false);
  });

  it("rejects ZIP/Office file magic bytes", () => {
    // ZIP magic: 50 4B 03 04
    expect(isLikelyText(buf([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]))).toBe(false);
  });

  it("rejects buffer full of null bytes", () => {
    expect(isLikelyText(buf(new Array(100).fill(0x00)))).toBe(false);
  });

  // -- Edge cases --

  it("rejects high ratio of control characters", () => {
    // Build a buffer that's mostly control characters (below 0x20, not whitespace)
    const bytes = [];
    for (let i = 0; i < 100; i++) {
      bytes.push(i % 10 === 0 ? 0x41 : 0x01); // 90% control chars, 10% 'A'
    }
    expect(isLikelyText(buf(bytes))).toBe(false);
  });

  it("accepts buffer with small number of control characters (under 5%)", () => {
    // 100 bytes: 96 'A' + 4 control chars = 4% control
    const bytes = new Array(96).fill(0x41).concat([0x01, 0x02, 0x03, 0x04]);
    expect(isLikelyText(buf(bytes))).toBe(true);
  });

  it("rejects invalid UTF-8 sequences", () => {
    // 0xC0 0x01 is an invalid UTF-8 sequence (overlong encoding)
    expect(isLikelyText(buf([0xc0, 0x01, 0x41, 0x42]))).toBe(false);
  });
});
