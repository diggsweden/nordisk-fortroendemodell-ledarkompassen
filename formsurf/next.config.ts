import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  ...(process.env.NEXT_PUBLIC_BASE_PATH && {
    basePath: process.env.NEXT_PUBLIC_BASE_PATH,
  }),
  // Self-contained server bundle for Docker / OCI deployments.
  // `pnpm start` (next start) keeps working; this only adds .next/standalone.
  output: "standalone",
  serverExternalPackages: [
    "@valkey/valkey-glide",
    "officeparser",
    "pdfjs-dist",
  ],
  cacheComponents: true,
  experimental: {
    instantNavigationDevToolsToggle: true,
    serverActions: {
      bodySizeLimit: "11mb",
    },
  },
  turbopack: {
    root: __dirname,
  },
};

export default withNextIntl(nextConfig);
