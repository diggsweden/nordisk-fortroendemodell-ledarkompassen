/**
 * Integration tests for POST /api/upload.
 *
 * Tier 3: Requires running Next.js dev server.
 * Set TEST_API_URL=http://localhost:3000 and ensure pnpm dev is running.
 */
import { describe, expect, it } from "vitest";

import { checkTier, isReachable } from "../helpers/env";
import { createTestPng } from "../helpers/test-data";

const tierOk = checkTier(3);
const TEST_API_URL = process.env.TEST_API_URL ?? "";

let serverReachable = false;

if (tierOk) {
  serverReachable = await isReachable(`${TEST_API_URL}/api/upload`).catch(
    () => false,
  );

  if (!serverReachable) {
    console.warn(
      `\n  /api/upload not reachable at ${TEST_API_URL}\n` +
        `   Ensure: pnpm dev is running and TEST_API_URL is correct\n`,
    );
  }
}

const canRun = tierOk && serverReachable;

describe.skipIf(!canRun)("POST /api/upload", () => {
  it("uploads a valid PNG file", async () => {
    const id = crypto.randomUUID();
    const pngBuffer = createTestPng();

    const formData = new FormData();
    formData.append(
      "file",
      new File([pngBuffer.buffer as ArrayBuffer], "test.png", {
        type: "image/png",
      }),
    );
    formData.append("id", id);

    const res = await fetch(`${TEST_API_URL}/api/upload`, {
      method: "POST",
      body: formData,
    });

    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      url: string;
      filename: string;
      mediaType: string;
      size: number;
    };

    expect(body.url).toBeTruthy();
    expect(body.filename).toBe("test.png");
    expect(body.mediaType).toBe("image/png");
  });

  it("rejects oversized files", async () => {
    const id = crypto.randomUUID();
    // 11 MB — exceeds the 10 MB limit
    const oversized = new Uint8Array(11 * 1024 * 1024);

    const formData = new FormData();
    formData.append(
      "file",
      new File([oversized], "big.png", { type: "image/png" }),
    );
    formData.append("id", id);

    const res = await fetch(`${TEST_API_URL}/api/upload`, {
      method: "POST",
      body: formData,
    });

    expect(res.status).toBe(400);
  });

  it("rejects non-allowed file types", async () => {
    const id = crypto.randomUUID();

    const formData = new FormData();
    formData.append(
      "file",
      new File(["hello world"], "test.txt", { type: "text/plain" }),
    );
    formData.append("id", id);

    const res = await fetch(`${TEST_API_URL}/api/upload`, {
      method: "POST",
      body: formData,
    });

    expect(res.status).toBe(400);
  });
});
