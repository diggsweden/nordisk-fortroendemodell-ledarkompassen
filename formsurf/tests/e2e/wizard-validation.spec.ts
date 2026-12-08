import { expect, test } from "@playwright/test";
import { skipAssistantIntro } from "./helpers/assistant-intro";
import { gotoHydrated } from "./helpers/hydration";

/**
 * E2E: Wizard forward navigation gates on client validation with
 * locale-aware messages.
 *
 * The wizard's first page holds the required context textareas. Clicking
 * "next" without filling them triggers the zodResolver parse with the
 * i18n error map, so the required message must render in the page locale —
 * not zod's default English ("Too small: expected string to have >=1
 * characters").
 *
 * No AI/analysis involved: this exercises only the client validation path,
 * so it runs fast and needs no external services.
 */
test.describe("Wizard client validation localization", () => {
  test("blocks forward nav and shows Swedish required messages", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/sv/form/hcg-self-assessment/form");

    const nextButton = page.getByTestId("wizard-next");
    await expect(nextButton).toBeVisible();
    await nextButton.click();

    await expect(
      page.getByText("Detta fält är obligatoriskt").first(),
    ).toBeVisible();

    // Still on page 1 — forward navigation was gated.
    await expect(
      page.getByRole("heading", { name: "Om ditt initiativ" }),
    ).toBeVisible();
  });

  test("shows English required messages on the English locale", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/en/form/hcg-self-assessment/form");
    await page.getByTestId("wizard-next").click();

    await expect(
      page.getByText("This field is required").first(),
    ).toBeVisible();
  });
});

/**
 * The AI risk assessment wizard uses the neutral "Steg" vocabulary (the
 * global default), while HCG overrides it with "Princip" via its per-form
 * messages — both served by the same wizard machinery. Its first page is
 * optional text fields plus one required checkbox group (AI system type);
 * its second page is all required radios/checkboxes. Forward nav gates on
 * both until the required fields are answered.
 */
test.describe("AI risk assessment wizard", () => {
  test("uses Steg vocabulary and gates each step on its required fields", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/sv/form/ai-risk-assessment/form");

    // Neutral step vocabulary — not HCG's "Princip"
    await expect(page.getByTestId("wizard-next")).toHaveText("Nästa - Steg 2");

    // Page 1 gates on the empty AI-system-type group
    await page.getByTestId("wizard-next").click();
    await expect(
      page.getByText("Detta fält är obligatoriskt").first(),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Steg 1 av 6/ }),
    ).toBeVisible();

    // One selection satisfies it; the optional text fields stay empty
    await page.getByRole("checkbox", { name: "Frågesvarsmodeller" }).click();
    await page.getByTestId("wizard-next").click();
    await expect(
      page.getByRole("heading", { name: /Steg 2 av 6/ }),
    ).toBeVisible();

    // Page 2 is required: forward navigation gates with localized messages
    await page.getByTestId("wizard-next").click();
    await expect(
      page.getByText("Detta fält är obligatoriskt").first(),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Steg 2 av 6/ }),
    ).toBeVisible();
  });
});
