/**
 * Upload server action validation tests.
 *
 * Tests the MIME detection + extension fallback + content validation flow
 * that guards what file types are accepted for upload.
 */

import type { Effect as EffectType } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — must be before action import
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
    readByUrl: () => Effect.succeed(null),
    readTextContent: () => Effect.succeed(""),
    getFilePath: () => "",
    deleteFile: () => Effect.void,
    deleteConversation: () => Effect.void,
    isInternalUploadUrl: () => false,
    parseUploadUrl: () => null,
  };

  const testLayer = Layer.succeed(
    FileStorageService,
    mockService as unknown as InstanceType<typeof FileStorageService>,
  );

  return {
    appRuntime: {
      runPromise: <A>(effect: EffectType.Effect<A>) =>
        Effect.runPromise(effect.pipe(Effect.provide(testLayer))),
    },
  };
});

// ---------------------------------------------------------------------------
// Import server action AFTER mocks are set up
// ---------------------------------------------------------------------------

const { uploadFile } = await import("./upload");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

function createFormData(
  content: Uint8Array,
  filename: string,
  id = VALID_UUID,
): FormData {
  const file = new File([content as BlobPart], filename);
  const formData = new FormData();
  formData.append("file", file);
  formData.append("id", id);
  return formData;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("uploadFile server action — MIME validation", () => {
  beforeEach(() => {
    mockFileTypeFromBuffer.mockReset();
  });

  it("rejects .txt with binary payload (null bytes)", async () => {
    mockFileTypeFromBuffer.mockResolvedValue(null);

    const binary = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x00]);
    const formData = createFormData(binary, "malicious.txt");

    const result = await uploadFile(formData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(400);
      expect(result.errorKey).toBe("UPLOAD_TYPE_NOT_ALLOWED");
    }
  });

  it("accepts .txt with valid UTF-8 content", async () => {
    mockFileTypeFromBuffer.mockResolvedValue(null);

    const text = new TextEncoder().encode("Hello, this is valid text content.");
    const formData = createFormData(text, "readme.txt");

    const result = await uploadFile(formData);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.mediaType).toBe("text/plain");
      expect(result.filename).toBe("readme.txt");
    }
  });

  it("rejects unknown extension when magic bytes return null", async () => {
    mockFileTypeFromBuffer.mockResolvedValue(null);

    const content = new TextEncoder().encode("some content");
    const formData = createFormData(content, "data.xyz");

    const result = await uploadFile(formData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(400);
      expect(result.errorKey).toBe("UPLOAD_TYPE_NOT_ALLOWED");
    }
  });

  it("accepts image with valid magic bytes (PNG)", async () => {
    mockFileTypeFromBuffer.mockResolvedValue({ mime: "image/png", ext: "png" });

    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const formData = createFormData(png, "photo.png");

    const result = await uploadFile(formData);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.mediaType).toBe("image/png");
    }
  });

  it("accepts PDF with valid magic bytes", async () => {
    mockFileTypeFromBuffer.mockResolvedValue({
      mime: "application/pdf",
      ext: "pdf",
    });

    const content = new TextEncoder().encode("%PDF-1.4");
    const formData = createFormData(content, "document.pdf");

    const result = await uploadFile(formData);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.mediaType).toBe("application/pdf");
    }
  });

  it("rejects file exceeding MAX_FILE_SIZE", async () => {
    // 10 MB + 1 byte
    const oversized = new Uint8Array(10 * 1024 * 1024 + 1);
    const formData = createFormData(oversized, "huge.png");

    const result = await uploadFile(formData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(400);
      expect(result.errorKey).toBe("UPLOAD_TOO_LARGE");
      expect(result.errorParams).toEqual({ maxSize: 10 });
    }
  });

  it("rejects invalid UUID as conversation id", async () => {
    mockFileTypeFromBuffer.mockResolvedValue({ mime: "image/png", ext: "png" });

    const content = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const formData = createFormData(content, "photo.png", "not-a-uuid");

    const result = await uploadFile(formData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(400);
    }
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
    const formData = createFormData(invalid, "sneaky.txt");

    const result = await uploadFile(formData);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.status).toBe(400);
      expect(result.errorKey).toBe("UPLOAD_TYPE_NOT_ALLOWED");
    }
  });
});
