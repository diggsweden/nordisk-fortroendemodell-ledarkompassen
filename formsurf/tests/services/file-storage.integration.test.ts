/**
 * Integration tests for FileStorageService.
 *
 * No external dependencies — local filesystem only, always runs.
 *
 * Run with: pnpm vitest run --config vitest.integration.config.ts tests/services/file-storage.integration.test.ts
 */

import { Cause, Effect, Exit, Option } from "effect";
import { afterAll, describe, expect, it } from "vitest";

import { FileStorageService } from "@/lib/effect/services/FileStorageService";
import { FileStorageLayer } from "../helpers/live-layer";
import { createTestPng } from "../helpers/test-data";

const TEST_CONVERSATION_ID = `test-${crypto.randomUUID()}`;

afterAll(async () => {
  // Clean up uploaded files for the test conversation
  await Effect.runPromise(
    Effect.gen(function* () {
      const service = yield* FileStorageService;
      yield* service.deleteConversation(TEST_CONVERSATION_ID);
    }).pipe(
      Effect.provide(FileStorageLayer),
      Effect.catch(() => Effect.void),
    ),
  );
});

describe("FileStorageService", () => {
  it("save stores a file and returns metadata", async () => {
    const buffer = createTestPng();

    const program = Effect.gen(function* () {
      const service = yield* FileStorageService;
      return yield* service.save(
        TEST_CONVERSATION_ID,
        { name: "test.png", size: buffer.byteLength },
        { buffer, verifiedMimeType: "image/png", extension: ".png" },
      );
    });

    const result = await Effect.runPromise(
      program.pipe(Effect.provide(FileStorageLayer)),
    );

    expect(result.url).toBeTruthy();
    expect(result.filename).toBe("test.png");
    expect(result.mediaType).toBe("image/png");
    expect(result.size).toBe(buffer.byteLength);
  });

  it("read retrieves a saved file", async () => {
    const buffer = createTestPng();

    const program = Effect.gen(function* () {
      const service = yield* FileStorageService;

      // Save first
      const saved = yield* service.save(
        TEST_CONVERSATION_ID,
        { name: "read-test.png", size: buffer.byteLength },
        { buffer, verifiedMimeType: "image/png", extension: ".png" },
      );

      // Derive relative path from the saved URL.
      // UPLOADS_URL_PREFIX defaults to "/uploads", so the URL is shaped as
      // "/uploads/{conversationId}/{fileId}.ext". Strip the leading prefix to
      // get the relative path expected by service.read().
      const uploadsPrefix = "/uploads/";
      const relativePath = saved.url.includes(uploadsPrefix)
        ? saved.url.slice(
            saved.url.indexOf(uploadsPrefix) + uploadsPrefix.length,
          )
        : null;

      if (!relativePath) {
        return yield* Effect.die(
          new Error("Could not extract relative path from URL"),
        );
      }

      // Read back
      return yield* service.read(relativePath);
    });

    const result = await Effect.runPromise(
      program.pipe(Effect.provide(FileStorageLayer)),
    );

    expect(result.mediaType).toBe("image/png");
    expect(result.data.byteLength).toBe(buffer.byteLength);
  });

  it("read returns NotFoundError for missing file", async () => {
    const program = Effect.gen(function* () {
      const service = yield* FileStorageService;
      return yield* service.read(
        `${TEST_CONVERSATION_ID}/nonexistent-file.png`,
      );
    });

    const exit = await Effect.runPromiseExit(
      program.pipe(Effect.provide(FileStorageLayer)),
    );

    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit) && Cause.hasFails(exit.cause)) {
      expect(Option.getOrThrow(Cause.findErrorOption(exit.cause))._tag).toBe(
        "NotFoundError",
      );
    }
  });
});
