import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const maxConcurrency = process.env.NEXT_STATIC_GENERATION_MAX_CONCURRENCY
  ? parseInt(process.env.NEXT_STATIC_GENERATION_MAX_CONCURRENCY, 10)
  : undefined;

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || undefined,
  ...(process.env.NEXT_PUBLIC_BASE_PATH && {
    basePath: process.env.NEXT_PUBLIC_BASE_PATH,
  }),
  serverExternalPackages: [
    "@valkey/valkey-glide",
    "officeparser",
    "pdfjs-dist",
  ],
  cacheComponents: true,
  reactCompiler: true,
  experimental: {
    instantNavigationDevToolsToggle: true,
    staticGenerationMaxConcurrency: maxConcurrency,
    serverActions: {
      bodySizeLimit: "11mb",
      // When served on per-form subdomains, Server Action requests must be
      // accepted from those hosts. Same-origin already passes; this is a
      // safety net for proxy setups where x-forwarded-host differs from the
      // Origin. Comma-separated, e.g. "ai.example.com,hcg.example.com" (dev:
      // "ai.localhost:3000,hcg.localhost:3000"). Wildcards like "*.example.com"
      // are supported.
      ...(process.env.SERVER_ACTIONS_ALLOWED_ORIGINS && {
        allowedOrigins: process.env.SERVER_ACTIONS_ALLOWED_ORIGINS.split(",")
          .map((origin) => origin.trim())
          .filter(Boolean),
      }),
    },
  },
  output: process.env.NEXT_STANDALONE ? "standalone" : undefined,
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
