import * as path from "node:path";
import { describe, expect, it } from "vitest";

import {
  isInternalUploadUrl,
  parseUploadUrl,
  resolveUploadPath,
} from "./safe-path";

const UPLOADS_ROOT = "/app/uploads";

// =============================================================================
// resolveUploadPath
// =============================================================================

describe("resolveUploadPath", () => {
  it("resolves a valid conversation/file path", () => {
    const result = resolveUploadPath("conv-123/file-456.png", UPLOADS_ROOT);
    expect(result).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: Yep.
    expect(result!.conversationId).toBe("conv-123");
    // biome-ignore lint/style/noNonNullAssertion: Yep.
    expect(result!.absolutePath).toBe(
      path.resolve(UPLOADS_ROOT, "conv-123/file-456.png"),
    );
    // biome-ignore lint/style/noNonNullAssertion: Yep.
    expect(result!.relativePath).toBe(path.join("conv-123", "file-456.png"));
  });

  // -- Traversal attacks --

  it("rejects ../etc/passwd", () => {
    expect(resolveUploadPath("../etc/passwd", UPLOADS_ROOT)).toBeNull();
  });

  it("rejects ../../etc/passwd", () => {
    expect(resolveUploadPath("../../etc/passwd", UPLOADS_ROOT)).toBeNull();
  });

  it("rejects conv-123/../../etc/passwd", () => {
    expect(
      resolveUploadPath("conv-123/../../etc/passwd", UPLOADS_ROOT),
    ).toBeNull();
  });

  it("rejects percent-encoded traversal (%2e%2e)", () => {
    expect(resolveUploadPath("%2e%2e/etc/passwd", UPLOADS_ROOT)).toBeNull();
  });

  it("rejects mixed encoded traversal (..%2f..)", () => {
    expect(resolveUploadPath("..%2f../etc/passwd", UPLOADS_ROOT)).toBeNull();
  });

  it("contains double-encoded traversal (%252e%252e) within uploads root", () => {
    // Single decode: %252e%252e -> %2e%2e (literal filename, not traversal)
    // This resolves to a path within uploads root — safe but odd filename
    const result = resolveUploadPath("%252e%252e/etc/passwd", UPLOADS_ROOT);
    expect(result).not.toBeNull();
    expect(
      // biome-ignore lint/style/noNonNullAssertion: Yep.
      result!.absolutePath.startsWith(path.resolve(UPLOADS_ROOT) + path.sep),
    ).toBe(true);
    // biome-ignore lint/style/noNonNullAssertion: Yep.
    expect(result!.conversationId).toBe("%2e%2e");
  });

  // -- Absolute paths --

  it("rejects absolute path /etc/passwd", () => {
    expect(resolveUploadPath("/etc/passwd", UPLOADS_ROOT)).toBeNull();
  });

  // -- Dot segments --

  it("rejects single dot segment", () => {
    expect(resolveUploadPath("./conv-123/file.png", UPLOADS_ROOT)).toBeNull();
  });

  it("rejects dot-only path", () => {
    expect(resolveUploadPath(".", UPLOADS_ROOT)).toBeNull();
  });

  it("rejects dotdot-only path", () => {
    expect(resolveUploadPath("..", UPLOADS_ROOT)).toBeNull();
  });

  // -- Empty / malformed --

  it("rejects empty string", () => {
    expect(resolveUploadPath("", UPLOADS_ROOT)).toBeNull();
  });

  it("rejects only slashes", () => {
    expect(resolveUploadPath("///", UPLOADS_ROOT)).toBeNull();
  });

  it("rejects invalid percent-encoding", () => {
    expect(resolveUploadPath("%ZZ/file.txt", UPLOADS_ROOT)).toBeNull();
  });

  // -- Valid paths --

  it("handles UUID-style conversation and file IDs", () => {
    const result = resolveUploadPath(
      "a1b2c3d4-e5f6-7890-abcd-ef1234567890/deadbeef-1234.docx",
      UPLOADS_ROOT,
    );
    expect(result).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: Yep.
    expect(result!.conversationId).toBe("a1b2c3d4-e5f6-7890-abcd-ef1234567890");
  });

  it("works with relative uploads root", () => {
    const result = resolveUploadPath("conv/file.txt", "uploads");
    expect(result).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: Yep.
    expect(result!.conversationId).toBe("conv");
  });
});

// =============================================================================
// parseUploadUrl
// =============================================================================

describe("parseUploadUrl", () => {
  it("parses a valid upload URL", () => {
    const url = new URL("http://localhost:3000/uploads/conv-1/file.png");
    const result = parseUploadUrl(url, UPLOADS_ROOT);
    expect(result).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: Yep.
    expect(result!.conversationId).toBe("conv-1");
  });

  it("parses path-only URL with base", () => {
    const url = new URL("/uploads/conv-1/file.txt", "http://localhost");
    const result = parseUploadUrl(url, UPLOADS_ROOT);
    expect(result).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: Yep.
    expect(result!.conversationId).toBe("conv-1");
  });

  it("rejects URL without /uploads/ prefix", () => {
    const url = new URL("http://localhost:3000/static/file.png");
    expect(parseUploadUrl(url, UPLOADS_ROOT)).toBeNull();
  });

  it("rejects traversal in upload URL", () => {
    const url = new URL("http://localhost:3000/uploads/../../etc/passwd");
    expect(parseUploadUrl(url, UPLOADS_ROOT)).toBeNull();
  });

  it("rejects encoded traversal in upload URL", () => {
    const url = new URL(
      "http://localhost:3000/uploads/%2e%2e/%2e%2e/etc/passwd",
    );
    expect(parseUploadUrl(url, UPLOADS_ROOT)).toBeNull();
  });

  it("rejects /uploads without trailing slash (not a file path)", () => {
    const url = new URL("http://localhost:3000/uploads");
    expect(parseUploadUrl(url, UPLOADS_ROOT)).toBeNull();
  });

  it("rejects /uploads/ with nothing after", () => {
    const url = new URL("http://localhost:3000/uploads/");
    expect(parseUploadUrl(url, UPLOADS_ROOT)).toBeNull();
  });
});

// =============================================================================
// isInternalUploadUrl
// =============================================================================

describe("isInternalUploadUrl", () => {
  it("returns true for /uploads/ paths", () => {
    const url = new URL("http://localhost/uploads/conv/file.png");
    expect(isInternalUploadUrl(url)).toBe(true);
  });

  it("returns false for other paths", () => {
    const url = new URL("http://localhost/static/file.png");
    expect(isInternalUploadUrl(url)).toBe(false);
  });

  it("returns true for external URLs with /uploads/ pathname (checks path only, not host)", () => {
    const url = new URL("https://evil.com/uploads/conv/file.png");
    expect(isInternalUploadUrl(url)).toBe(true);
  });

  it("returns false for external URLs without /uploads/ pathname", () => {
    const url = new URL("https://evil.com/files/conv/file.png");
    expect(isInternalUploadUrl(url)).toBe(false);
  });
});
