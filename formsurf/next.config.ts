import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  /* config options here */
  serverExternalPackages: ["@valkey/valkey-glide"],
  cacheComponents: true,
  turbopack: {
    root: __dirname,
  },
};

export default withNextIntl(nextConfig);
