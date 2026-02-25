import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("auth utilities", () => {
  beforeEach(() => {
    vi.stubEnv("AUTH_SECRET", "test-secret-that-is-at-least-32-chars-long!!");
    vi.stubEnv("AUTH_PASSWORD", "correct-password");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("verifyPassword", () => {
    it("returns true for correct password", async () => {
      const { verifyPassword } = await import("./auth");
      expect(verifyPassword("correct-password")).toBe(true);
    });

    it("returns false for incorrect password", async () => {
      const { verifyPassword } = await import("./auth");
      expect(verifyPassword("wrong-password")).toBe(false);
    });

    it("returns false for empty string", async () => {
      const { verifyPassword } = await import("./auth");
      expect(verifyPassword("")).toBe(false);
    });

    it("throws when AUTH_PASSWORD is not set", async () => {
      vi.stubEnv("AUTH_PASSWORD", "");
      const { verifyPassword } = await import("./auth");
      expect(() => verifyPassword("anything")).toThrow("AUTH_PASSWORD");
    });
  });

  describe("createAuthToken / verifyAuthToken", () => {
    it("creates a token that can be verified", async () => {
      const { createAuthToken, verifyAuthToken } = await import("./auth");
      const token = await createAuthToken();
      const result = await verifyAuthToken(token);
      expect(result).toBe(true);
    });

    it("rejects a tampered token", async () => {
      const { createAuthToken, verifyAuthToken } = await import("./auth");
      const token = await createAuthToken();
      const tampered = `${token.slice(0, -5)}XXXXX`;
      const result = await verifyAuthToken(tampered);
      expect(result).toBe(false);
    });

    it("rejects a completely invalid token", async () => {
      const { verifyAuthToken } = await import("./auth");
      const result = await verifyAuthToken("not-a-jwt");
      expect(result).toBe(false);
    });
  });

  describe("getSafeRedirectUrl", () => {
    it("returns the URL for valid relative paths", async () => {
      const { getSafeRedirectUrl } = await import("./auth");
      expect(getSafeRedirectUrl("/form/hcg")).toBe("/form/hcg");
    });

    it("returns / for undefined", async () => {
      const { getSafeRedirectUrl } = await import("./auth");
      expect(getSafeRedirectUrl(undefined)).toBe("/");
    });

    it("returns / for empty string", async () => {
      const { getSafeRedirectUrl } = await import("./auth");
      expect(getSafeRedirectUrl("")).toBe("/");
    });

    it("returns / for protocol-relative URLs (open redirect prevention)", async () => {
      const { getSafeRedirectUrl } = await import("./auth");
      expect(getSafeRedirectUrl("//evil.com")).toBe("/");
    });

    it("returns / for absolute URLs", async () => {
      const { getSafeRedirectUrl } = await import("./auth");
      expect(getSafeRedirectUrl("https://evil.com")).toBe("/");
    });
  });
});
