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

      const composer = document
        .querySelector('[data-testid="chat-composer"]')
        ?.getBoundingClientRect();

      return {
        drawer: height("#chat-drawer"),
        log: height('#chat-drawer [role="log"]'),
        composer: composer?.height ?? 0,
        composerBottom: composer?.bottom ?? 0,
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

  test("expands to the full viewport and back", async ({ page }) => {
    const toggle = page.getByTestId("chat-expand-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    const collapsed = await measure(page);
    // Collapsed deliberately leaves the form behind the sheet reachable.
    expect(collapsed.drawer).toBeLessThan(collapsed.viewport * 0.8);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const expanded = await measure(page);

    expect(expanded.drawer).toBeCloseTo(expanded.viewport, 0);
    expect(expanded.log).toBeGreaterThan(collapsed.log);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect((await measure(page)).drawer).toBeCloseTo(collapsed.drawer, 0);
  });

  test("reopening the drawer starts collapsed again", async ({ page }) => {
    await page.getByTestId("chat-expand-toggle").click();
    await expect(page.getByTestId("chat-expand-toggle")).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    await page.getByRole("button", { name: "Close chat" }).click();
    await page.getByTestId("chat-fab").click();

    await expect(page.getByTestId("chat-expand-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  test("does not open the keyboard just because the drawer opened", async ({
    page,
  }) => {
    // Focusing the composer raises the software keyboard on a touch device, so
    // the drawer announces itself by taking focus on the panel instead.
    const focused = await page.evaluate(() => ({
      coarsePointer: window.matchMedia("(pointer: coarse)").matches,
      isComposer:
        document.activeElement?.getAttribute("data-slot") ===
        "input-group-control",
      isShell: document.activeElement?.id === "chat-drawer",
    }));

    expect(focused.coarsePointer).toBe(true);
    expect(focused.isComposer).toBe(false);
    expect(focused.isShell).toBe(true);
  });

  test("keeps the composer above the software keyboard", async ({ page }) => {
    // `interactiveWidget: "resizes-content"` makes the keyboard shrink the
    // layout viewport, which is what this resize stands in for — Chromium has
    // no software keyboard to raise. Without it the sheet keeps its old height
    // and the composer ends up below the fold, behind the keyboard.
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      "content",
      /interactive-widget=resizes-content/,
    );

    await page.setViewportSize({ width: 390, height: 364 });
    await page.waitForTimeout(400);

    const { composerBottom, viewport, log, drawer } = await measure(page);
    expect(composerBottom).toBeLessThanOrEqual(viewport + 1);

    // A percentage height would hand 65% of an already-halved viewport to a
    // composer that does not shrink, putting the log back at a few pixels. The
    // sheet takes the whole viewport instead once it gets this short.
    expect(drawer).toBeCloseTo(viewport, 0);
    expect(log).toBeGreaterThan(100);
  });
});

test.describe("chat drawer layout on desktop", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("has no expand toggle on the lg rail", async ({ page }) => {
    await skipAssistantIntro(page);
    await page.goto("/en/form/hcg-self-assessment/form");
    await expect(page.locator("#chat-drawer")).toHaveAttribute(
      "data-open",
      "true",
    );

    // Rendered for the a11y tree either way; the rail has nothing to uncover.
    await expect(page.getByTestId("chat-expand-toggle")).toBeHidden();
    await expect(
      page.locator('#chat-drawer [data-slot="input-group-control"]'),
    ).toBeFocused();
  });
});
