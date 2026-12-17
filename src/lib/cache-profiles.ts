import type { CacheLife } from "next/dist/server/use-cache/cache-life";

/**
 * Cache profile for analysis results.
 *
 * - Stale after 15 minutes (serve stale while revalidating)
 * - Revalidate every 15 minutes in background
 * - Expire after 1 hour (matches Valkey TTL)
 */
export const ANALYSIS_CACHE_PROFILE: CacheLife = {
  stale: 900,
  revalidate: 900,
  expire: 3600,
};
