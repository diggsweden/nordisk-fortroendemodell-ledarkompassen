import { expect, test } from "@playwright/test";
import { gotoHydrated } from "./helpers/hydration";

/**
 * E2E: the assistant heading tracks the active principle, and stepping
 * forward does not reset the conversation.
 *
 * The chat drawer lives outside the paged form content, so navigation must
 * not remount it. This asserts that the user's own message survives a step
 * change — no AI response is awaited, so the test does not depend on model
 * latency or availability.
 *
 * DOM structure (from source):
 *   - Drawer: <aside id="chat-drawer">, header <h2> + optional <p>
 *   - Textarea: [data-slot="input-group-control"]
 *   - Messages: div[data-role="user"]
 */
test.describe("Assistant heading follows the active principle", () => {
  test("updates on step change and keeps conversation history", async ({
    page,
  }) => {
    await gotoHydrated(page, "/sv/form/hcg-self-assessment/form");

    const drawer = page.locator("#chat-drawer");
    await expect(drawer).toBeVisible();
    const header = drawer.locator("header");

    // Intro step: neutral heading only, no principle line
    await expect(header.getByRole("heading", { level: 2 })).toHaveText(
      "AI-assistent",
    );
    await expect(header.getByText(/Princip/)).toHaveCount(0);

    // Start a conversation on the intro step
    const textarea = drawer.locator('[data-slot="input-group-control"]');
    await textarea.fill("Vad betyder den här frågan?");
    await textarea.press("Enter");
    const userMessage = page.locator('[data-role="user"]').first();
    await expect(userMessage).toBeVisible({ timeout: 10_000 });

    // Fill the required context fields so forward navigation is allowed.
    // Note: getByLabel is ambiguous here because each field also has an
    // adjacent "explain this question" info button whose aria-label embeds
    // the field's label text as a substring (e.g. `Fråga AI om "Vad handlar
    // ditt initiativ om?"`), so getByLabel's fuzzy substring match resolves
    // to both the button and the textarea. getByRole("textbox", ...) targets
    // only the actual form control.
    await page
      .getByRole("textbox", { name: "Vad handlar ditt initiativ om?" })
      .fill("En medborgarportal för digitala tjänster.");
    await page
      .getByRole("textbox", {
        name: "Vem är tjänsten eller produkten till för?",
      })
      .fill("Invånare som ansöker om bygglov.");
    await page
      .getByRole("textbox", { name: "Vad är din roll i organisationen?" })
      .fill("Chef för digitala tjänster.");

    await page.getByTestId("wizard-next").click();

    // Heading now names principle 1
    await expect(
      header.getByText(
        "Princip 1 — Sätt mänskliga behov och vardagsliv i centrum",
      ),
    ).toBeVisible();
    // The neutral title is still the drawer's accessible name
    await expect(header.getByRole("heading", { level: 2 })).toHaveText(
      "AI-assistent",
    );

    // History survived the step change
    await expect(userMessage).toBeVisible();
    await expect(userMessage).toContainText("Vad betyder den här frågan?");
  });
});
