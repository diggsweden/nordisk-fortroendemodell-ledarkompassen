// @vitest-environment node
import { jwtVerify } from "jose";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("jose", () => ({
  jwtVerify: vi.fn(),
}));

const mockJwtVerify = vi.mocked(jwtVerify);

vi.mock("next-intl/middleware", () => ({
  default: () => () => NextResponse.next(),
}));

vi.mock("./i18n/routing", () => ({
  routing: {
    locales: ["en", "no"],
    defaultLocale: "en",
    localePrefix: "as-needed",
    localeCookie: false,
    localeDetection: false,
    pathnames: { "/": "/", "/login": "/login" },
  },
}));

vi.mock("@valkey/valkey-glide", () => ({
  GlideClient: { createClient: vi.fn() },
}));

function createRequest(
  path: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    cookie?: string;
  } = {},
): NextRequest {
  const { method = "GET", headers = {}, cookie } = options;
  const h = new Headers(headers);
  if (cookie) {
    h.set("cookie", cookie);
  }
  const req = new NextRequest(new URL(path, "http://localhost:3000"), {
    method,
    headers: h,
  });
  return req;
}

// Import proxy once — auth check reads process.env.AUTH_PASSWORD at request time
const { default: proxy } = await import("./proxy");

// =============================================================================
// Auth Disabled
// =============================================================================

describe("proxy auth gate", () => {
  afterEach(() => {
    mockJwtVerify.mockReset();
    delete process.env.AUTH_PASSWORD;
    delete process.env.AUTH_SECRET;
    delete process.env.API_ACCESS_TOKEN;
  });

  describe("when auth is disabled (no AUTH_PASSWORD)", () => {
    it("passes GET / through", async () => {
      const res = await proxy(createRequest("/"));
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(307);
    });

    it("passes POST /api/chat through", async () => {
      const res = await proxy(createRequest("/api/chat", { method: "POST" }));
      expect(res.status).not.toBe(401);
    });

    it("passes POST /api/upload through", async () => {
      const res = await proxy(createRequest("/api/upload", { method: "POST" }));
      expect(res.status).not.toBe(401);
    });

    it("passes GET /api/results/abc/pdf through", async () => {
      const res = await proxy(createRequest("/api/results/abc/pdf"));
      expect(res.status).not.toBe(401);
    });

    it("passes server actions through", async () => {
      const res = await proxy(
        createRequest("/en/form/hcg", {
          method: "POST",
          headers: { "next-action": "abc123" },
        }),
      );
      expect(res.status).not.toBe(401);
    });

    it("passes page requests through", async () => {
      const res = await proxy(createRequest("/en/form/hcg"));
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(307);
    });
  });

  // =============================================================================
  // Auth Enabled
  // =============================================================================

  describe("when auth is enabled", () => {
    beforeEach(() => {
      process.env.AUTH_PASSWORD = "test-password";
      process.env.AUTH_SECRET = "test-secret-that-is-at-least-32-chars-long!!";
    });

    // =========================================================================
    // Unauthenticated — API routes return 401
    // =========================================================================

    describe("unauthenticated API routes return 401", () => {
      it("POST /api/chat", async () => {
        const res = await proxy(createRequest("/api/chat", { method: "POST" }));
        expect(res.status).toBe(401);
        const body = await res.json();
        expect(body.error).toBe("Unauthorized");
      });

      it("POST /api/upload", async () => {
        const res = await proxy(
          createRequest("/api/upload", { method: "POST" }),
        );
        expect(res.status).toBe(401);
        const body = await res.json();
        expect(body.error).toBe("Unauthorized");
      });

      it("GET /api/results/[uuid]/pdf", async () => {
        const res = await proxy(
          createRequest(
            "/api/results/550e8400-e29b-41d4-a716-446655440000/pdf",
          ),
        );
        expect(res.status).toBe(401);
      });
    });

    // =========================================================================
    // Unauthenticated — server actions return 401
    // =========================================================================

    describe("unauthenticated server actions return 401", () => {
      it("POST with next-action header (submitAndAnalyze)", async () => {
        const res = await proxy(
          createRequest("/en/form/hcg", {
            method: "POST",
            headers: { "next-action": "action-id-123" },
          }),
        );
        expect(res.status).toBe(401);
        const body = await res.json();
        expect(body.error).toBe("Unauthorized");
      });

      it("POST with next-action header (generateLiveKitToken)", async () => {
        const res = await proxy(
          createRequest("/en/form/hcg", {
            method: "POST",
            headers: { "next-action": "livekit-token-action" },
          }),
        );
        expect(res.status).toBe(401);
      });
    });

    // =========================================================================
    // Unauthenticated — pages redirect to /login
    // =========================================================================

    describe("unauthenticated pages redirect to /login", () => {
      it("GET /", async () => {
        const res = await proxy(createRequest("/"));
        expect(res.status).toBe(307);
        // biome-ignore lint/style/noNonNullAssertion: Yep.
        const location = new URL(res.headers.get("location")!);
        expect(location.pathname).toBe("/login");
        expect(location.searchParams.get("redirect")).toBe("/");
      });

      it("GET /en", async () => {
        const res = await proxy(createRequest("/en"));
        expect(res.status).toBe(307);
        // biome-ignore lint/style/noNonNullAssertion: Yep.
        const location = new URL(res.headers.get("location")!);
        expect(location.pathname).toBe("/login");
        expect(location.searchParams.get("redirect")).toBe("/en");
      });

      it("GET /en/form/hcg", async () => {
        const res = await proxy(createRequest("/en/form/hcg"));
        expect(res.status).toBe(307);
        // biome-ignore lint/style/noNonNullAssertion: Yep.
        const location = new URL(res.headers.get("location")!);
        expect(location.pathname).toBe("/login");
        expect(location.searchParams.get("redirect")).toBe("/en/form/hcg");
      });

      it("GET /en/results/[uuid]", async () => {
        const res = await proxy(
          createRequest("/en/results/550e8400-e29b-41d4-a716-446655440000"),
        );
        expect(res.status).toBe(307);
        // biome-ignore lint/style/noNonNullAssertion: Yep.
        const location = new URL(res.headers.get("location")!);
        expect(location.pathname).toBe("/login");
      });

      it("GET /no/skjema/hcg (Norwegian locale)", async () => {
        const res = await proxy(createRequest("/no/skjema/hcg"));
        expect(res.status).toBe(307);
        // biome-ignore lint/style/noNonNullAssertion: Yep.
        const location = new URL(res.headers.get("location")!);
        expect(location.pathname).toBe("/login");
        expect(location.searchParams.get("redirect")).toBe("/no/skjema/hcg");
      });

      it("GET /en/privacy-policy (about page)", async () => {
        const res = await proxy(createRequest("/en/privacy-policy"));
        expect(res.status).toBe(307);
        // biome-ignore lint/style/noNonNullAssertion: Yep.
        const location = new URL(res.headers.get("location")!);
        expect(location.pathname).toBe("/login");
      });
    });

    // =========================================================================
    // Login page is always accessible
    // =========================================================================

    describe("login page is always accessible without auth", () => {
      it("GET /login", async () => {
        const res = await proxy(createRequest("/login"));
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(307);
      });

      it("GET /en/login", async () => {
        const res = await proxy(createRequest("/en/login"));
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(307);
      });

      it("GET /no/login", async () => {
        const res = await proxy(createRequest("/no/login"));
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(307);
      });
    });

    // =========================================================================
    // Authenticated requests pass through
    // =========================================================================

    describe("authenticated requests pass through", () => {
      beforeEach(() => {
        mockJwtVerify.mockResolvedValue({
          payload: { purpose: "auth" },
          protectedHeader: { alg: "HS256" },
          key: { type: "oct" },
        } as unknown as Awaited<ReturnType<typeof jwtVerify>>);
      });

      it("GET / with valid cookie", async () => {
        const res = await proxy(
          createRequest("/", { cookie: "auth-token=valid-jwt" }),
        );
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(307);
      });

      it("POST /api/chat with valid cookie", async () => {
        const res = await proxy(
          createRequest("/api/chat", {
            method: "POST",
            cookie: "auth-token=valid-jwt",
          }),
        );
        expect(res.status).not.toBe(401);
      });

      it("POST /api/upload with valid cookie", async () => {
        const res = await proxy(
          createRequest("/api/upload", {
            method: "POST",
            cookie: "auth-token=valid-jwt",
          }),
        );
        expect(res.status).not.toBe(401);
      });

      it("GET /api/results/[uuid]/pdf with valid cookie", async () => {
        const res = await proxy(
          createRequest(
            "/api/results/550e8400-e29b-41d4-a716-446655440000/pdf",
            { cookie: "auth-token=valid-jwt" },
          ),
        );
        expect(res.status).not.toBe(401);
      });

      it("server action with valid cookie", async () => {
        const res = await proxy(
          createRequest("/en/form/hcg", {
            method: "POST",
            headers: { "next-action": "action-id-123" },
            cookie: "auth-token=valid-jwt",
          }),
        );
        expect(res.status).not.toBe(401);
      });

      it("GET /en/form/hcg with valid cookie", async () => {
        const res = await proxy(
          createRequest("/en/form/hcg", {
            cookie: "auth-token=valid-jwt",
          }),
        );
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(307);
      });

      it("GET /en/results/[uuid] with valid cookie", async () => {
        const res = await proxy(
          createRequest("/en/results/550e8400-e29b-41d4-a716-446655440000", {
            cookie: "auth-token=valid-jwt",
          }),
        );
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(307);
      });
    });

    // =========================================================================
    // Invalid tokens treated as unauthenticated
    // =========================================================================

    describe("invalid/expired tokens are rejected", () => {
      beforeEach(() => {
        mockJwtVerify.mockRejectedValue(new Error("token expired"));
      });

      it("redirects page with expired cookie", async () => {
        const res = await proxy(
          createRequest("/en/form/hcg", {
            cookie: "auth-token=expired-jwt",
          }),
        );
        expect(res.status).toBe(307);
        // biome-ignore lint/style/noNonNullAssertion: Yep.
        const location = new URL(res.headers.get("location")!);
        expect(location.pathname).toBe("/login");
      });

      it("returns 401 for API route with expired cookie", async () => {
        const res = await proxy(
          createRequest("/api/chat", {
            method: "POST",
            cookie: "auth-token=expired-jwt",
          }),
        );
        expect(res.status).toBe(401);
      });

      it("returns 401 for server action with expired cookie", async () => {
        const res = await proxy(
          createRequest("/en/form/hcg", {
            method: "POST",
            headers: { "next-action": "action-id" },
            cookie: "auth-token=expired-jwt",
          }),
        );
        expect(res.status).toBe(401);
      });
    });

    // =========================================================================
    // Trusted requests bypass auth
    // =========================================================================

    describe("trusted requests bypass auth entirely", () => {
      beforeEach(() => {
        process.env.API_ACCESS_TOKEN = "trusted-token";
      });

      it("API route passes through with access token", async () => {
        const res = await proxy(
          createRequest("/api/chat", {
            method: "POST",
            headers: { "X-Api-Access-Token": "trusted-token" },
          }),
        );
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(307);
      });

      it("page request passes through with access token", async () => {
        const res = await proxy(
          createRequest("/en/form/hcg", {
            headers: { "X-Api-Access-Token": "trusted-token" },
          }),
        );
        expect(res.status).not.toBe(401);
        expect(res.status).not.toBe(307);
      });
    });
  });
});
