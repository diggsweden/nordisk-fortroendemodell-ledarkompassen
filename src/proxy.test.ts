// @vitest-environment node
import { jwtVerify } from "jose";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PRINT_SECRET_HEADER, printSecret } from "./lib/print-secret";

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
    pathnames: {
      "/": "/",
      "/login": "/login",
      "/form/[formId]": "/form/[formId]",
      "/form/[formId]/form": "/form/[formId]/form",
      "/results/[uuid]": { en: "/results/[uuid]", no: "/resultater/[uuid]" },
    },
  },
}));

vi.mock("@valkey/valkey-glide", () => ({
  GlideClient: { createClient: vi.fn() },
}));

// Mock the host→form map with stable test doubles so these tests never break
// when the real subdomains or form ids are renamed. This is a unit test: it
// exercises the proxy's virtualization logic, not the config.
const TEST_HOST_TO_FORM: Record<string, string> = {
  formhost: "test-form",
  otherhost: "other-form",
};

vi.mock("./lib/form-hosts", () => ({
  getFormIdForHost: (host?: string | null) =>
    host ? TEST_HOST_TO_FORM[host.split(":")[0].split(".")[0]] : undefined,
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

    it.each(["/login", "/en/login", "/no/login"])(
      "returns 404 for GET %s",
      async (path) => {
        const res = await proxy(createRequest(path));
        expect(res.status).toBe(404);
      },
    );

    it("returns 404 for the login server action", async () => {
      const res = await proxy(
        createRequest("/login", {
          method: "POST",
          headers: { "next-action": "login-action" },
        }),
      );
      expect(res.status).toBe(404);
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

      it("POST with next-action header (uploadFile)", async () => {
        const res = await proxy(
          createRequest("/en/form/hcg", {
            method: "POST",
            headers: { "next-action": "upload-action" },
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

// =============================================================================
// The PDF printer's print-page requests
// =============================================================================

describe("proxy print secret", () => {
  const PAGE = "/en/print/results/abc";
  const withSecret = (value = printSecret() ?? "") => ({
    headers: { [PRINT_SECRET_HEADER]: value },
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("leaves print pages open while the gate is off", async () => {
    const res = await proxy(createRequest(PAGE));
    expect(res.status).not.toBe(404);
    expect(res.status).not.toBe(307);
  });

  describe("with the gate on", () => {
    beforeEach(() => {
      vi.stubEnv("AUTH_PASSWORD", "test-password");
      vi.stubEnv("AUTH_SECRET", "test-secret-that-is-at-least-32-chars-long!!");
    });

    it.each([PAGE, "/print/results/abc", "/print/dev-report"])(
      "passes %s",
      async (path) => {
        const res = await proxy(createRequest(path, withSecret()));
        expect(res.status).not.toBe(307);
        expect(res.status).not.toBe(401);
      },
    );

    it("redirects a print page with a wrong secret", async () => {
      const res = await proxy(createRequest(PAGE, withSecret("nope")));
      expect(res.status).toBe(307);
    });

    it("redirects a print page without the header", async () => {
      const res = await proxy(createRequest(PAGE));
      expect(res.status).toBe(307);
    });

    it.each(["/en/form/hcg", "/en/printer", "/"])(
      "does not open %s",
      async (path) => {
        const res = await proxy(createRequest(path, withSecret()));
        expect(res.status).toBe(307);
      },
    );

    it("does not open API routes", async () => {
      const res = await proxy(
        createRequest("/api/results/abc/pdf", withSecret()),
      );
      expect(res.status).toBe(401);
    });
  });
});

// =============================================================================
// Per-form subdomain virtualization
//
// Auth is disabled here so requests reach the host-based virtualization step.
// The host→form map is mocked (TEST_HOST_TO_FORM above), so these assertions
// are independent of the real subdomains and form ids and survive renaming
// them.
// =============================================================================

/** The internal destination of a `NextResponse.rewrite`, or null. */
function rewrittenPathname(res: NextResponse): string | null {
  const dest = res.headers.get("x-middleware-rewrite");
  return dest ? new URL(dest).pathname : null;
}

describe("proxy form subdomain virtualization", () => {
  afterEach(() => {
    delete process.env.AUTH_PASSWORD;
    delete process.env.API_ACCESS_TOKEN;
  });

  const onHost = (host: string) => (path: string) =>
    proxy(createRequest(path, { headers: { host } }));

  describe("mapped subdomain -> its form", () => {
    const form = onHost("formhost.example.com");

    it("rewrites root to the default-locale form (prerendered path)", async () => {
      const res = await form("/");
      expect(rewrittenPathname(res)).toBe("/en/form/test-form/form");
    });

    it("rewrites a locale-prefixed root to that locale's form page", async () => {
      const res = await form("/no");
      expect(rewrittenPathname(res)).toBe("/no/form/test-form/form");
    });

    it("redirects an explicit default-locale root to the bare root", async () => {
      const res = await form("/en");
      expect(res.status).toBe(307);
      // biome-ignore lint/style/noNonNullAssertion: redirect always sets location
      expect(new URL(res.headers.get("location")!).pathname).toBe("/");
    });

    it("bounces an explicit /form/* path to root (hides the internal path)", async () => {
      const res = await form("/form/test-form");
      expect(res.status).toBe(307);
      // biome-ignore lint/style/noNonNullAssertion: redirect always sets location
      expect(new URL(res.headers.get("location")!).pathname).toBe("/");
    });

    it("bounces a default-locale-prefixed /form/* path to the bare root", async () => {
      const res = await form("/en/form/test-form");
      expect(res.status).toBe(307);
      // biome-ignore lint/style/noNonNullAssertion: redirect always sets location
      expect(new URL(res.headers.get("location")!).pathname).toBe("/");
    });

    it("bounces any other form's path to root (single-form subdomain)", async () => {
      const res = await form("/form/other-form");
      expect(res.status).toBe(307);
      // biome-ignore lint/style/noNonNullAssertion: redirect always sets location
      expect(new URL(res.headers.get("location")!).pathname).toBe("/");
    });

    it("bounces a locale-prefixed /form/* path to the localized root", async () => {
      const res = await form("/no/form/test-form");
      expect(res.status).toBe(307);
      // biome-ignore lint/style/noNonNullAssertion: redirect always sets location
      expect(new URL(res.headers.get("location")!).pathname).toBe("/no");
    });

    const uuid = "550e8400-e29b-41d4-a716-446655440000";

    it("rewrites a bare results URL into the form's results route", async () => {
      const res = await form(`/results/${uuid}`);
      expect(rewrittenPathname(res)).toBe(`/en/form/test-form/results/${uuid}`);
    });

    it("rewrites a localized results URL for its locale", async () => {
      const res = await form(`/no/resultater/${uuid}`);
      expect(rewrittenPathname(res)).toBe(`/no/form/test-form/results/${uuid}`);
    });

    it("redirects a default-locale-prefixed results URL to the bare one", async () => {
      const res = await form(`/en/results/${uuid}`);
      expect(res.status).toBe(307);
      // biome-ignore lint/style/noNonNullAssertion: redirect always sets location
      expect(new URL(res.headers.get("location")!).pathname).toBe(
        `/results/${uuid}`,
      );
    });

    it("leaves a results segment from another locale to i18n routing", async () => {
      const res = await form(`/no/results/${uuid}`);
      expect(rewrittenPathname(res)).not.toBe(
        `/no/form/test-form/results/${uuid}`,
      );
    });

    it("passes shared routes (/assistant) through untouched", async () => {
      const res = await form("/assistant");
      expect(rewrittenPathname(res)).toBeNull();
      expect(res.status).not.toBe(307);
    });
  });

  describe("a second mapped subdomain -> its own form", () => {
    it("rewrites root to the other form", async () => {
      const res = await onHost("otherhost.example.com")("/");
      expect(rewrittenPathname(res)).toBe("/en/form/other-form/form");
    });
  });

  describe("Server Action redirect follow-up (origin host, forwarded host)", () => {
    it("virtualizes by x-forwarded-host when host is the bare origin", async () => {
      const uuid = "550e8400-e29b-41d4-a716-446655440000";
      const res = await proxy(
        createRequest(`/results/${uuid}`, {
          headers: {
            host: "localhost:3000",
            "x-forwarded-host": "formhost.example.com",
          },
        }),
      );
      expect(rewrittenPathname(res)).toBe(`/en/form/test-form/results/${uuid}`);
    });
  });

  describe("non-form host", () => {
    it("does not virtualize (root passes through to i18n)", async () => {
      const res = await onHost("unknown.example.com")("/");
      expect(rewrittenPathname(res)).toBeNull();
      expect(res.status).not.toBe(307);
    });
  });
});
