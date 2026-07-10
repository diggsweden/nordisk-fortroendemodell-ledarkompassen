/**
 * Next.js 16 Proxy - Rate limiting for AI endpoints.
 *
 * Protects API routes and server actions from abuse using IP-based rate limiting.
 *
 * Configuration:
 * - NODE_ENV=test: Use in-memory store (for testing)
 * - VALKEY_HOST set: Use Valkey (for production)
 * - Neither: Rate limiting disabled (default for development)
 */

import { GlideClient } from "@valkey/valkey-glide";
import { jwtVerify } from "jose";
import { type NextRequest, NextResponse, userAgent } from "next/server";
import createMiddleware from "next-intl/middleware";
import {
  type RateLimiterAbstract,
  RateLimiterMemory,
  RateLimiterRes,
  RateLimiterValkeyGlide,
} from "rate-limiter-flexible";
import { getFormSlug } from "./forms/slugs";
import { routing } from "./i18n/routing";
import { getFormIdForHost } from "./lib/form-hosts";

// Rate limit config: 10 requests per 30 seconds
const RATE_LIMIT_POINTS = 10;
const RATE_LIMIT_DURATION = 30;

// Initialize rate limiter based on configuration
async function createRateLimiter(): Promise<RateLimiterAbstract | null> {
  // In-memory store for testing
  if (process.env.NODE_ENV === "test") {
    return new RateLimiterMemory({
      points: RATE_LIMIT_POINTS,
      duration: RATE_LIMIT_DURATION,
    });
  }

  if (process.env.VALKEY_HOST) {
    const valkeyAddress = {
      host: process.env.VALKEY_HOST,
      port: parseInt(process.env.VALKEY_PORT ?? "6379", 10),
    };
    const credentials =
      process.env.VALKEY_USERNAME && process.env.VALKEY_PASSWORD
        ? {
            username: process.env.VALKEY_USERNAME,
            password: process.env.VALKEY_PASSWORD,
          }
        : undefined;

    const valkeyClient = await GlideClient.createClient({
      addresses: [valkeyAddress],
      credentials,
    });

    return new RateLimiterValkeyGlide({
      storeClient: valkeyClient,
      keyPrefix: "ai-forms-rl",
      points: RATE_LIMIT_POINTS,
      duration: RATE_LIMIT_DURATION,
    });
  }

  console.warn("Rate limiting disabled");

  // No rate limiting (development default)
  return null;
}

const rateLimiter = await createRateLimiter();

async function handleApiRequest(request: NextRequest): Promise<NextResponse> {
  // Get client identifier
  const clientIp = request.headers.get("x-client-ip");

  // Bypass Next.js internal requests (we can call ourselves in certain scenarios).
  if (!clientIp) return NextResponse.next();

  // Reject requests without a browser-like User-Agent (returns 403 when
  // the UA header is missing or does not parse as a known browser).
  //
  // This is a lightweight abuse-mitigation measure for environments
  // without a full WAF or API authentication in front of these routes.
  // Legitimate non-browser clients (curl, uptime probes, integration
  // tests) must either set a browser-like User-Agent or be allow-listed
  // upstream via the X-Api-Access-Token check performed earlier in the
  // request lifecycle (see isTrustedRequest / proxy() below).
  const ua = userAgent(request);
  if (!ua.browser.name) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Skip rate limiting if not configured
  if (!rateLimiter) {
    return NextResponse.next();
  }

  try {
    // Consume 1 point per request
    const rateLimiterRes = await rateLimiter.consume(clientIp);

    // Forward request with rate limit headers
    const response = NextResponse.next();
    response.headers.set("X-RateLimit-Limit", RATE_LIMIT_POINTS.toString());
    response.headers.set(
      "X-RateLimit-Remaining",
      rateLimiterRes.remainingPoints.toString(),
    );
    response.headers.set(
      "X-RateLimit-Reset",
      (Date.now() + rateLimiterRes.msBeforeNext).toString(),
    );

    return response;
  } catch (rateLimiterRes) {
    if (!(rateLimiterRes instanceof RateLimiterRes)) {
      throw rateLimiterRes;
    }
    const retryAfter = Math.ceil(rateLimiterRes.msBeforeNext / 1000);

    return NextResponse.json(
      { error: "Rate limit exceeded" },
      {
        status: 429,
        headers: {
          "X-RateLimit-Limit": "10",
          "X-RateLimit-Remaining": "0",
          "Retry-After": retryAfter.toString(),
        },
      },
    );
  }
}

const handleI18nRouting = createMiddleware(routing);

// Subdomain form virtualization ---------------------------------------------

// Localized first path segments of the form route, e.g. "form", "skjema",
// "formular", ... Used to hide explicit /form/* URLs on a form subdomain.
const FORM_PATH_PREFIXES = new Set(
  Object.values(routing.pathnames["/form/[formSlug]"]).map(
    (localized) => localized.split("/")[1],
  ),
);

/**
 * On a per-form subdomain, serve the form at the subdomain root and hide the
 * `/form/<slug>` path.
 *
 * Returns a response to short-circuit, or `null` to fall through to normal
 * i18n routing (shared routes like `/results`, `/assistant`, `/login`).
 */
function handleFormSubdomain(
  request: NextRequest,
  formId: string,
): NextResponse | null {
  const segments = request.nextUrl.pathname.split("/").filter(Boolean);
  const hasLocale = (routing.locales as readonly string[]).includes(
    segments[0],
  );
  const locale = hasLocale ? segments[0] : routing.defaultLocale;
  const rest = hasLocale ? segments.slice(1) : segments;

  // Subdomain root -> serve this host's form. Rewrites straight to the
  // internal (prerendered) route; the locale segment is always explicit
  // internally even when `localePrefix: "as-needed"` hides it in the URL.
  if (rest.length === 0) {
    // An explicit default-locale prefix (e.g. "/en") must canonicalize to the
    // bare root, mirroring next-intl's `localePrefix: "as-needed"` handling
    // of the default locale — which the rewrite below would otherwise bypass,
    // leaving the same form served at both "/" and "/en".
    if (hasLocale && locale === routing.defaultLocale) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      return NextResponse.redirect(url);
    }
    const slug = getFormSlug(formId, locale);
    if (!slug) return null; // form unavailable for this locale -> normal 404
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}/form/${slug}/form`;
    return NextResponse.rewrite(url);
  }

  // Explicit /form/* (any locale) -> bounce to root, so the slug never shows
  // and the other form is not reachable from this subdomain.
  if (FORM_PATH_PREFIXES.has(rest[0])) {
    const url = request.nextUrl.clone();
    url.pathname =
      hasLocale && locale !== routing.defaultLocale ? `/${locale}` : "/";
    return NextResponse.redirect(url);
  }

  return null;
}

const AUTH_COOKIE_NAME = "auth-token";

function getAuthSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(secret);
}

async function isAuthenticated(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return false;

  try {
    await jwtVerify(token, getAuthSecret());
    return true;
  } catch {
    return false;
  }
}

function isLoginPage(pathname: string): boolean {
  return pathname === "/login" || /^\/[a-z]{2}\/login$/.test(pathname);
}

function isTrustedRequest(request: NextRequest): boolean {
  return (
    !!process.env.API_ACCESS_TOKEN &&
    request.headers.get("X-Api-Access-Token") === process.env.API_ACCESS_TOKEN
  );
}

// Future hardening: when self-hosted on Upsun, the platform sets
// `x-client-country` on inbound requests. We could allow-list expected
// regions via that header and reject the rest before they reach the
// downstream handlers. Self-hosted deployments outside Upsun would not
// receive this header, so any check added here must remain optional.
export default async function proxy(request: NextRequest) {
  if (isTrustedRequest(request)) {
    return NextResponse.next();
  }

  const pathname = request.nextUrl.pathname;

  if (process.env.AUTH_PASSWORD && !isLoginPage(pathname)) {
    const authenticated = await isAuthenticated(request);

    if (!authenticated) {
      const isApiRoute = pathname.startsWith("/api/");
      const isServerAction =
        request.method === "POST" && request.headers.has("next-action");

      if (isApiRoute || isServerAction) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  const isApiRoute = pathname.startsWith("/api/");

  if (isApiRoute) {
    return handleApiRequest(request);
  }

  // Per-form subdomains: render the form at root, hide /form/<slug>.
  const formId = getFormIdForHost(request.headers.get("host"));
  if (formId) {
    const virtualized = handleFormSubdomain(request, formId);
    if (virtualized) return virtualized;
  }

  return handleI18nRouting(request);
}

export const config = {
  // Match routes where we need either:
  // 1) rate limiting (API routes), or
  // 2) i18n routing (pages).
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.well-known|.*\\.svg$).*)",
  ],
};
