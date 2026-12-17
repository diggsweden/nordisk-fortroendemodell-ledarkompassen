/**
 * Setup for integration tests.
 *
 * Stubs Next.js-specific modules so Effect services can be imported
 * outside the Next.js runtime.
 */
import { Agent, setGlobalDispatcher } from "undici";
import { vi } from "vitest";

// Node's fetch gives up on a request when no response headers have arrived
// within five minutes, and a model call that is not streamed sends none until
// the whole answer is written. A reasoning model can take longer than that
// for one eval call (the sentence grader on a run of 100 sentences): the
// request was dropped at 300 s and the AI SDK started it again, silently, up
// to three times — fifteen minutes and three generations for no answer. Let
// such a call finish; the evals bound their calls themselves.
const MODEL_CALL_PATIENCE_MS = 45 * 60_000;
setGlobalDispatcher(
  new Agent({
    headersTimeout: MODEL_CALL_PATIENCE_MS,
    bodyTimeout: MODEL_CALL_PATIENCE_MS,
  }),
);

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
