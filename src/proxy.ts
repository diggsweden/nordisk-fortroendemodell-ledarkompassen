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
import { routing, type SupportedLocale } from "./i18n/routing";
import { getFormIdForHost } from "./lib/form-hosts";
import { isPrintSecret, PRINT_SECRET_HEADER } from "./lib/print-secret";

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
      // Keep rate-limit keys in the same logical DB as the rest of the app's
      // Valkey state, so a test stack (VALKEY_DB=1) stays isolated from dev.
      databaseId: parseInt(process.env.VALKEY_DB ?? "0", 10),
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

// First path segment of the form route ("form"), derived from the routing
// config. Used to hide explicit /form/* URLs on a form subdomain.
const FORM_PATH_PREFIX = routing.pathnames["/form/[formId]"].split("/")[1];

/**
 * On a per-form subdomain, serve the form at the subdomain root and hide the
 * `/form/<formId>` path.
 *
 * Returns a response to short-circuit, or `null` to fall through to normal
 * i18n routing (shared routes like `/assistant`, `/login`).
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
    // A locale the form does not support rewrites to a never-prerendered
    // path, so the app renders its localized not-found page — a real 404.
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}/form/${formId}/form`;
    return NextResponse.rewrite(url);
  }

  // Explicit /form/* -> bounce to root, so the internal path never shows and
  // the other form is not reachable from this subdomain.
  if (rest[0] === FORM_PATH_PREFIX) {
    const url = request.nextUrl.clone();
    url.pathname =
      hasLocale && locale !== routing.defaultLocale ? `/${locale}` : "/";
    return NextResponse.redirect(url);
  }

  // Results keep their bare localized URL (e.g. /resultat/<uuid>) but are
  // served from under the host's form, whose layout gives them its app bar.
  const resultsSegment =
    routing.pathnames["/results/[uuid]"][locale as SupportedLocale].split(
      "/",
    )[1];
  if (rest.length === 2 && rest[0] === resultsSegment) {
    const url = request.nextUrl.clone();
    // Canonicalize an explicit default-locale prefix, as for the root above.
    if (hasLocale && locale === routing.defaultLocale) {
      url.pathname = `/${rest.join("/")}`;
      return NextResponse.redirect(url);
    }
    url.pathname = `/${locale}/form/${formId}/results/${rest[1]}`;
    return NextResponse.rewrite(url);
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

/** A print page (`/print/…` or `/<locale>/print/…`). */
function isPrintPage(pathname: string): boolean {
  return /^(\/[a-z]{2})?\/print(\/|$)/.test(pathname);
}

/**
 * The PDF printer's own request for a print page (see lib/print-secret).
 * It passes the password gate only; locale routing still runs, as the print
 * page needs it.
 */
function isPrintRequest(request: NextRequest): boolean {
  return (
    isPrintPage(request.nextUrl.pathname) &&
    isPrintSecret(request.headers.get(PRINT_SECRET_HEADER))
  );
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

  // Without a password there is nothing to log in to: 404 the login page (and
  // its server action, which would throw) instead of serving a dead form.
  if (!process.env.AUTH_PASSWORD && isLoginPage(pathname)) {
    return new NextResponse(null, { status: 404 });
  }

  if (process.env.AUTH_PASSWORD && !isLoginPage(pathname)) {
    const authenticated =
      isPrintRequest(request) || (await isAuthenticated(request));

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

  // Per-form subdomains: render the form at root, hide /form/<formId>.
  //
  // `x-forwarded-host` covers Next's own follow-up request after a Server
  // Action redirect: it fetches the target from the server's origin, so
  // `host` is the bare origin, while the original host travels in the
  // forwarded header Next sets. Without it, the post-submit redirect to
  // /results/<uuid> renders as a 404 and the client falls back to a full
  // navigation. Spoofing it only selects which form's pages are served.
  const formId =
    getFormIdForHost(request.headers.get("host")) ??
    getFormIdForHost(request.headers.get("x-forwarded-host"));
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
