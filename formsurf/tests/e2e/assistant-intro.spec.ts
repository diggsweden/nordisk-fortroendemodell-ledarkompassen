import { expect, test } from "@playwright/test";
import { skipAssistantIntro } from "./helpers/assistant-intro";

/**
 * First-visit AI assistant introduction on the form page.
 *
 * The intro is a dialog in the same shell as the chat drawer. Accepting
 * morphs it into the docked drawer; dismissing leaves the FAB available.
 */
test.describe("AI assistant introduction", () => {
  test.beforeEach(async ({ page }) => {
    // Disable the 3s auto-accept so assertions aren't racing the timer.
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("shows the intro on a first visit and opens the drawer on accept", async ({
    page,
  }) => {
    await page.goto("/en/form/hcg-self-assessment/form");

    const intro = page.getByTestId("assistant-intro");
    await expect(intro).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Hi! I'm your AI Assistant." }),
    ).toBeVisible();
    await expect(page.getByText("Explain questions")).toBeVisible();
    await expect(page.getByText("Search the knowledge base")).toBeVisible();

    const drawer = page.locator("#chat-drawer");
    await expect(drawer).toHaveAttribute("data-phase", "intro");
    await expect(drawer).toHaveAttribute("data-open", "false");

    await page.getByTestId("assistant-intro-accept").click();

    await expect(intro).toBeHidden();
    await expect(drawer).toHaveAttribute("data-phase", "drawer");
    await expect(drawer).toHaveAttribute("data-open", "true");
    await expect(
      drawer.locator('[data-slot="input-group-control"]'),
    ).toBeVisible();
  });

  test("Esc dismisses the intro and the FAB can reopen the drawer", async ({
    page,
  }) => {
    await page.goto("/en/form/hcg-self-assessment/form");

    const intro = page.getByTestId("assistant-intro");
    await expect(intro).toBeVisible();

    await page.keyboard.press("Escape");

    await expect(intro).toBeHidden();
    const drawer = page.locator("#chat-drawer");
    await expect(drawer).toHaveAttribute("data-open", "false");

    const fab = page.locator('button[data-testid="chat-fab"]');
    await expect(fab).toBeVisible();
    await fab.click();
    await expect(drawer).toHaveAttribute("data-open", "true");
  });

  test("does not show the intro again in the same session", async ({
    page,
  }) => {
    await page.goto("/en/form/hcg-self-assessment/form");
    await expect(page.getByTestId("assistant-intro")).toBeVisible();
    await page.getByTestId("assistant-intro-close").click();
    await expect(page.getByTestId("assistant-intro")).toBeHidden();

    await page.reload();

    await expect(page.getByTestId("assistant-intro")).toHaveCount(0);
    await expect(page.locator("#chat-drawer")).toHaveAttribute(
      "data-phase",
      "drawer",
    );
  });

  test("is skipped when the session flag is already set", async ({ page }) => {
    await skipAssistantIntro(page);
    await page.goto("/en/form/hcg-self-assessment/form");

    await expect(page.getByTestId("assistant-intro")).toHaveCount(0);
    await expect(page.locator("#chat-drawer")).toHaveAttribute(
      "data-open",
      "true",
    );
  });
});
