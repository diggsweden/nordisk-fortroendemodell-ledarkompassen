/**
 * Upload route validation tests.
 *
 * Tests the MIME detection + extension fallback + content validation flow
 * that guards what file types are accepted for upload.
 */

import { Effect, Layer } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — must be before route import
// ---------------------------------------------------------------------------

const mockFileTypeFromBuffer = vi.fn();
vi.mock("file-type", () => ({
  fileTypeFromBuffer: mockFileTypeFromBuffer,
}));

// Mock the Effect runtime to provide a test FileStorageService.
// Rejection tests never reach save(); acceptance tests get a simple stub.
vi.mock("@/lib/effect/runtime", async () => {
  const { Effect, Layer } = await import("effect");
  const { FileStorageService } = await import(
    "@/lib/effect/services/FileStorageService"
  );

  const mockService = {
    save: vi
      .fn()
      .mockImplementation(
        (
          _convId: string,
          file: { name: string; size: number },
          options: { verifiedMimeType: string; extension: string },
        ) =>
          Effect.succeed({
            fileId: "test-file-id",
            url: `/uploads/${_convId}/test-file-id${options.extension}`,
            filename: file.name,
            mediaType: options.verifiedMimeType,
            size: file.size,
          }),
      ),
    read: () =>
      Effect.succeed({ data: new Uint8Array(), mediaType: "text/plain" }),
    getFilePath: () => "",
    deleteConversation: () => Effect.succeed(undefined),
    isInternalUploadUrl: () => false,
    parseUploadUrl: () => null,
  };

  const testLayer = Layer.succeed(
    FileStorageService,
    mockService as unknown as typeof FileStorageService.Type,
  );

  return {
    appRuntime: {
      runPromise: (
        effect: Effect.Effect<unknown, never, typeof FileStorageService>,
      ) => Effect.runPromise(effect.pipe(Effect.provide(testLayer))),
    },
  };
});

// ---------------------------------------------------------------------------
// Import route handler AFTER mocks are set up
// ---------------------------------------------------------------------------

const { POST } = await import("./route");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

function createUploadRequest(
  content: Uint8Array,
  filename: string,
  id = VALID_UUID,
): Request {
  const file = new File([content], filename);
  const formData = new FormData();
  formData.append("file", file);
  formData.append("id", id);
  return new Request("http://localhost/api/upload", {
    method: "POST",
    body: formData,
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/upload — MIME validation", () => {
  beforeEach(() => {
    mockFileTypeFromBuffer.mockReset();
  });

  it("rejects .txt with binary payload (null bytes)", async () => {
    mockFileTypeFromBuffer.mockResolvedValue(null);

    const binary = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x00]);
    const request = createUploadRequest(binary, "malicious.txt");

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain("not allowed");
  });

  it("accepts .txt with valid UTF-8 content", async () => {
    mockFileTypeFromBuffer.mockResolvedValue(null);

    const text = new TextEncoder().encode("Hello, this is valid text content.");
    const request = createUploadRequest(text, "readme.txt");

    const response = await POST(request);
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.mediaType).toBe("text/plain");
    expect(body.filename).toBe("readme.txt");
  });

  it("rejects unknown extension when magic bytes return null", async () => {
    mockFileTypeFromBuffer.mockResolvedValue(null);

    const content = new TextEncoder().encode("some content");
    const request = createUploadRequest(content, "data.xyz");

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain("not allowed");
  });

  it("accepts image with valid magic bytes (PNG)", async () => {
    mockFileTypeFromBuffer.mockResolvedValue({ mime: "image/png", ext: "png" });

    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const request = createUploadRequest(png, "photo.png");

    const response = await POST(request);
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.mediaType).toBe("image/png");
  });

  it("accepts PDF with valid magic bytes", async () => {
    mockFileTypeFromBuffer.mockResolvedValue({
      mime: "application/pdf",
      ext: "pdf",
    });

    const content = new TextEncoder().encode("%PDF-1.4");
    const request = createUploadRequest(content, "document.pdf");

    const response = await POST(request);
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.mediaType).toBe("application/pdf");
  });

  it("rejects file exceeding MAX_FILE_SIZE", async () => {
    // 10 MB + 1 byte
    const oversized = new Uint8Array(10 * 1024 * 1024 + 1);
    const request = createUploadRequest(oversized, "huge.png");

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain("exceeds maximum");
  });

  it("rejects invalid UUID as conversation id", async () => {
    mockFileTypeFromBuffer.mockResolvedValue({ mime: "image/png", ext: "png" });

    const content = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const request = createUploadRequest(content, "photo.png", "not-a-uuid");

    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it("rejects .txt with invalid UTF-8 (no null bytes)", async () => {
    mockFileTypeFromBuffer.mockResolvedValue(null);

    // Invalid UTF-8: 0xC0 0x01 is an overlong encoding, no null bytes present
    const invalid = new Uint8Array([
      0x48,
      0x65,
      0x6c,
      0x6c,
      0x6f, // "Hello"
      0xc0,
      0x01, // invalid UTF-8 sequence
      0x41,
      0x42, // "AB"
    ]);
    const request = createUploadRequest(invalid, "sneaky.txt");

    const response = await POST(request);
    expect(response.status).toBe(400);

    const body = await response.json();
    expect(body.error).toContain("not allowed");
  });
});
