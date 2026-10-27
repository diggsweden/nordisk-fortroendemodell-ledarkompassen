import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const staticGenerationMaxConcurrency = process.env
  .NEXT_STATIC_GENERATION_MAX_CONCURRENCY
  ? parseInt(process.env.NEXT_STATIC_GENERATION_MAX_CONCURRENCY, 10)
  : undefined;

const cpus = process.env.NEXT_CPUS
  ? parseInt(process.env.NEXT_CPUS, 10)
  : undefined;

// When served on per-form subdomains, Server Action requests must be
// accepted from those hosts. Same-origin already passes; this is a
// safety net for proxy setups where x-forwarded-host differs from the
// Origin. Comma-separated, e.g. "ai.example.com,hcg.example.com" (dev:
// "ai.localhost:3000,hcg.localhost:3000"). Wildcards like "*.example.com"
// are supported.
const allowedOrigins = process.env.SERVER_ACTIONS_ALLOWED_ORIGINS
  ? process.env.SERVER_ACTIONS_ALLOWED_ORIGINS.split(",")

      .map((origin) => origin.trim())
      .filter(Boolean)
  : undefined;

const nextConfig: NextConfig = {
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? undefined,
  serverExternalPackages: [
    "@valkey/valkey-glide",
    "officeparser",
    "pdfjs-dist",
  ],
  cacheComponents: true,
  // Explicit since 16.4 warns when it is unset. Kept off to preserve current
  // prefetch behavior; adopting Partial Prefetching is a separate change.
  partialPrefetching: false,
  reactCompiler: true,
  experimental: {
    // The 16.4 default, made explicit: next dev/build check the npm registry
    // and remind only about upgrades that fix advisories for this version.
    agentUpgrade: "security",
    staticGenerationMaxConcurrency,
    cpus,
    serverActions: {
      bodySizeLimit: "11mb",
      allowedOrigins,
    },
  },
  output: process.env.NEXT_STANDALONE ? "standalone" : undefined,
  // The report-PDF fonts are read from disk at runtime (see src/lib/pdf/fonts.ts)
  // and are not import-traced, so include them in the standalone output.
  outputFileTracingIncludes: {
    "/api/results/\\[uuid\\]/pdf": ["src/lib/pdf/fonts/**/*"],
    // The standalone tracer resolves @swc/helpers subpaths with the "default"
    // export condition, so it only copies cjs/*.cjs. Node 24 resolves the same
    // require() through "module-sync", which points at esm/*.js — files that
    // never made it into the output. Copy the whole package instead.
    "/*": ["node_modules/.pnpm/@swc+helpers@*/node_modules/@swc/helpers/**/*"],
  },
  turbopack: {
    root: import.meta.dirname,
  },
  async headers() {
    return [
      {
        source: "/:path*{/}?",
        headers: [
          {
            key: "X-Accel-Buffering",
            value: "no",
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
