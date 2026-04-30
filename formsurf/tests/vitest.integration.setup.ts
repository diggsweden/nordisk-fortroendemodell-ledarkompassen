/**
 * Setup for integration tests.
 *
 * Stubs Next.js-specific modules so Effect services can be imported
 * outside the Next.js runtime.
 */
import { vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "en",
  useMessages: () => ({}),
  useTimeZone: () => "UTC",
  useNow: () => new Date(),
  useFormatter: () => ({
    dateTime: (date: Date) => date.toISOString(),
    number: (num: number) => num.toString(),
    relativeTime: () => "",
  }),
}));

// ---------------------------------------------------------------------------
// Tier availability logging
// ---------------------------------------------------------------------------
import { checkTier } from "./helpers/env";

console.info("\n Integration test tier availability:");
for (const tier of [1, 2, 3, 4] as const) {
  checkTier(tier);
}
