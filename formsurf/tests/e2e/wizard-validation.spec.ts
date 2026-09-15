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

  test("focuses an error summary naming the step, on every refused attempt", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/en/form/hcg-self-assessment/form");

    const summary = page.getByTestId("wizard-error-summary");
    await page.getByTestId("wizard-next").click();

    await expect(summary).toBeFocused();
    await expect(
      summary.getByRole("heading", { name: /could not be opened/ }),
    ).toBeVisible();
    const links = summary.getByRole("link");
    await expect(links.first()).toBeVisible();

    // The second attempt is where a live region goes silent: same fields,
    // same wording, nothing changed. Focus has to move again.
    await page.getByTestId("wizard-next").click();
    await expect(summary).toBeFocused();

    // A link lands focus on the control inside the field it points at — the
    // href names the wrapper, but the wrapper is not what gets focus.
    const firstLink = links.first();
    const wrapper = await firstLink.getAttribute("href");
    await firstLink.click();
    await expect(page.locator(`${wrapper} :focus`)).toBeVisible();
  });

  test("offers only the steps already reached on the stepper", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/en/form/hcg-self-assessment/form");

    const step = (n: number) => page.locator(`[data-step="${n}"]`);
    const last = await page.locator("[data-step]").count();

    // A page is opened by advancing onto it. Steps ahead are shown as plain
    // content — not buttons, not disabled buttons — so there is nothing to
    // press and no tab stop to wade through.
    await expect(step(last)).not.toHaveRole("button");
    await expect(
      page.getByRole("navigation", { name: "Form pages" }).getByRole("button"),
    ).toHaveCount(1);
    await step(last).click();
    await expect(step(1)).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("wizard-error-summary")).not.toBeAttached();
  });

  test("drops a question from the summary as soon as it is answered", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/en/form/hcg-self-assessment/form");

    const summary = page.getByTestId("wizard-error-summary");
    await page.getByTestId("wizard-next").click();
    const before = await summary.getByRole("link").count();
    expect(before).toBeGreaterThan(1);

    // Answer the first listed question and leave it: the rejected field
    // revalidates on blur and the summary is derived from live errors.
    await summary.getByRole("link").first().click();
    const field = page.locator("textarea:focus");
    await expect(field).toHaveAttribute("name", "project-description");
    await field.fill("An assistant for case workers");
    await field.blur();

    await expect(summary.getByRole("link")).toHaveCount(before - 1);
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
 * messages — both served by the same wizard machinery.
 *
 * Every page gates on its OWN required fields. Page 1 is four optional text
 * fields plus one required checkbox group (`ai-system-type`, `.min(1)`);
 * page 2 is all required radios. The page-1 group is easy to miss when
 * reading the form — this test used to assert that page 1 was all-optional,
 * and started failing the moment the group gained its `.min(1)`.
 */
test.describe("AI risk assessment wizard", () => {
  test("uses Steg vocabulary and gates each page on its own required fields", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/sv/form/ai-risk-assessment/form");

    // Neutral step vocabulary — not HCG's "Princip"
    await expect(page.getByTestId("wizard-next")).toHaveText("Nästa - Steg 2");

    // Page 1's checkbox group is unanswered, so the first move is refused —
    // and says so, naming the step that would not open.
    await page.getByTestId("wizard-next").click();
    await expect(page.getByTestId("wizard-error-summary")).toBeFocused();
    await expect(
      page.getByRole("heading", { name: "Steg 2 kunde inte öppnas" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Steg 1 av 6/ }),
    ).toBeVisible();

    // Answer it, and the same click lands.
    await page
      .locator('[data-field-wrapper="ai-system-type"] [role="checkbox"]')
      .first()
      .click();
    await page.getByTestId("wizard-next").click();
    await expect(
      page.getByRole("heading", { name: /Steg 2 av 6/ }),
    ).toBeVisible();
    await expect(page.getByTestId("wizard-error-summary")).not.toBeAttached();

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
