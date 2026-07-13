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

// Hooks are stubbed, but createTranslator is passed through from the real
// module (targeted passthrough only; do not spread the whole actual module,
// it drags in server/react exports the mock deliberately hides).
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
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
    createTranslator: actual.createTranslator,
  };
});

// ---------------------------------------------------------------------------
// Tier availability logging
// ---------------------------------------------------------------------------
import { checkTier } from "./helpers/env";

console.info("\n Integration test tier availability:");
for (const tier of [1, 2, 3, 4] as const) {
  checkTier(tier);
}
