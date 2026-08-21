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

    // A partial-height sheet measured out at zero form fields visible above it
    // while costing the log half its space, so the sheet takes the viewport.
    expect(drawer).toBeCloseTo(viewport, 0);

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

  test("closing is how the form gets uncovered, and it keeps the thread", async ({
    page,
  }) => {
    // The sheet covers the form outright, so this is the only way back to it.
    // It has to be cheap, and it must not cost the conversation.
    await page
      .locator('#chat-drawer [data-slot="input-group-control"]')
      .fill("vad menas med princip 1?");

    await page.getByTestId("chat-close").click();
    await expect(page.locator("#chat-drawer")).toHaveAttribute(
      "data-open",
      "false",
    );
    await expect(page.getByTestId("chat-fab")).toBeVisible();

    await page.getByTestId("chat-fab").click();
    await expect(page.locator("#chat-drawer")).toHaveAttribute(
      "data-open",
      "true",
    );
    await expect(
      page.locator('#chat-drawer [data-slot="input-group-control"]'),
    ).toHaveValue("vad menas med princip 1?");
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

    // Being a full 100dvh is what makes this self-correcting: a percentage
    // would hand most of an already-halved viewport to a composer that does
    // not shrink, putting the log back at a few pixels.
    expect(drawer).toBeCloseTo(viewport, 0);
    expect(log).toBeGreaterThan(100);
  });
});

test.describe("chat drawer layout on desktop", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("keeps the rail's own geometry and focuses the composer", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await page.goto("/en/form/hcg-self-assessment/form");
    const drawer = page.locator("#chat-drawer");
    await expect(drawer).toHaveAttribute("data-open", "true");

    // The rail is a fixed-width column at 80dvh, not the phone's full-height
    // sheet — none of the mobile geometry may leak up past `lg`.
    const rail = await drawer.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });
    expect(rail.w).toBe(400);
    expect(rail.h).toBeLessThan(await page.evaluate(() => window.innerHeight));

    // A fine pointer has no keyboard to raise, so the composer takes focus.
    await expect(
      page.locator('#chat-drawer [data-slot="input-group-control"]'),
    ).toBeFocused();
  });
});
