import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Stub server-only (no-op outside Next.js server context)
vi.mock("server-only", () => ({}));

// Cleanup after each test
afterEach(() => {
  cleanup();
});

// Mock next/navigation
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

// Mock next-intl — hooks are stubbed, but createTranslator is passed through
// from the real module (targeted passthrough only; do not spread the whole
// actual module, it drags in server/react exports the mock deliberately hides).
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

// Mock React's useId for consistent test output
let idCounter = 0;
vi.mock("react", async () => {
  const actual = await vi.importActual("react");
  return {
    ...actual,
    useId: () => `:test-id-${idCounter++}:`,
  };
});

// Reset ID counter before each test
afterEach(() => {
  idCounter = 0;
});
