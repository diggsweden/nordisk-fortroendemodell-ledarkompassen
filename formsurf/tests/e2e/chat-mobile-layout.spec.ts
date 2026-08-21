import { expect, test } from "@playwright/test";
import { skipAssistantIntro } from "./helpers/assistant-intro";

/**
 * Vertical budget inside the docked chat drawer on a phone.
 *
 * The drawer is a fixed-height sheet, so the composer and the message log
 * compete for the same pixels. The composer's minimum heights used to be
 * unconditional, which left the log a 37px slit on a 664px-tall viewport —
 * answers streamed in behind the input instead of above it.
 */
test.describe("chat drawer layout on mobile", () => {
  // 390x664 is the visible viewport of an iPhone 13 in Safari with the
  // browser chrome showing — the smallest common case, and the one reported.
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile: true,
    contextOptions: { reducedMotion: "reduce" },
  });

  /** Live geometry of the drawer's three stacked regions. */
  async function measure(page: import("@playwright/test").Page) {
    return page.evaluate(() => {
      const height = (selector: string) =>
        document.querySelector(selector)?.getBoundingClientRect().height ?? 0;

      return {
        drawer: height("#chat-drawer"),
        log: height('#chat-drawer [role="log"]'),
        composer: height('[data-testid="chat-composer"]'),
        viewport: window.innerHeight,
      };
    });
  }

  test.beforeEach(async ({ page }) => {
    await skipAssistantIntro(page);
    await page.goto("/en/form/hcg-self-assessment/form");
    await expect(page.locator("#chat-drawer")).toHaveAttribute(
      "data-open",
      "true",
    );
    await expect(page.getByTestId("chat-composer")).toBeVisible();
  });

  test("gives the message log more room than the composer", async ({
    page,
  }) => {
    const { drawer, log, composer, viewport } = await measure(page);

    // The sheet has to be worth opening: a half-viewport drawer leaves too
    // little behind the header and composer to read an answer in.
    expect(drawer).toBeGreaterThan(viewport * 0.6);

    // The log is the point of the panel; the composer must not out-rank it.
    expect(log).toBeGreaterThan(composer);
    expect(log).toBeGreaterThan(drawer * 0.45);
  });

  test("keeps the log readable when the textarea grows", async ({ page }) => {
    const before = await measure(page);

    // Type well past the growth cap: field-sizing:content grows the textarea
    // until max-height stops it, and every pixel it takes comes off the log.
    await page
      .locator('#chat-drawer [data-slot="input-group-control"]')
      .fill(Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join("\n"));

    const after = await measure(page);

    // Growth is allowed, but it may not consume the conversation.
    expect(after.composer).toBeLessThan(before.drawer * 0.55);
    expect(after.log).toBeGreaterThan(before.drawer * 0.3);
  });
});
