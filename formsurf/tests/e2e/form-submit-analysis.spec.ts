import { expect, test } from "@playwright/test";
import { skipAssistantIntro } from "./helpers/assistant-intro";
import { gotoHydrated } from "./helpers/hydration";

/**
 * E2E: Form fill → submit → wait for analysis → verify results page.
 *
 * The AI risk assessment schema requires all fields to be filled.
 * Required text fields: organization-number, organization-name, ai-system-name
 * Optional text: ai-system-url
 * Checkbox groups (array): ai-system-type, affected-groups, system-used-in,
 *   data-storage, data-protection-methods, training-measurements
 * Radio (enum yes/no): users-informed, data-usage-lawful, sensitive-data-processed,
 *   social-scoring, biometric-identification,
 *   license-requirements, security-analysis, organization-responsibility,
 *   system-components, data-sharing-third-party, data-sharing-misuse,
 *   data-retention, collection-bias, automatic-updates,
 *   user-testing, traceability-monitoring, malfunction-planning, system-optimization,
 *   decision-making-used, decision-notification
 * Radio (enum yes/no/not-applicable): reproducible-results, ai-interaction-notification,
 *   ai-content-notification, system-explainability, decision-notification
 * Select: data-availability, decision-making
 *
 * After submit the server action redirects to /{locale}/results/{uuid}
 * which renders a report with a PDF download button.
 *
 * The full analysis (an LLM pipeline) can take 5 minutes or more, so this
 * test is tagged @smoke and excluded from the default `pnpm test:e2e` run.
 * It runs only via `pnpm test:e2e:smoke`, against a real backing stack.
 */
test.describe("Form submit and analysis", { tag: "@smoke" }, () => {
  // The LLM pipeline dominates wall-clock; give it generous headroom.
  test.setTimeout(600_000);

  test("fills form, submits, waits for results page with PDF download", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/en/form/ai-risk-assessment/form");

    // -----------------------------------------------------------------------
    // Fill required text fields
    // -----------------------------------------------------------------------
    await page.locator('input[name="organization-number"]').fill("556000-1234");
    await page
      .locator('input[name="organization-name"]')
      .fill("Test Organisation AB");
    await page.locator('input[name="ai-system-name"]').fill("Test AI System");

    // -----------------------------------------------------------------------
    // Checkbox groups — check one option in each group
    // -----------------------------------------------------------------------

    // ai-system-type
    await page
      .locator('input[type="checkbox"][name="ai-system-type"][value="nlp"]')
      .check();

    // affected-groups
    await page
      .locator(
        'input[type="checkbox"][name="affected-groups"][value="general-public"]',
      )
      .check();

    // system-used-in
    await page
      .locator(
        'input[type="checkbox"][name="system-used-in"][value="education"]',
      )
      .check();

    // data-storage
    await page
      .locator(
        'input[type="checkbox"][name="data-storage"][value="own-servers"]',
      )
      .check();

    // data-protection-methods
    await page
      .locator(
        'input[type="checkbox"][name="data-protection-methods"][value="encryption"]',
      )
      .check();

    // training-measurements
    await page
      .locator(
        'input[type="checkbox"][name="training-measurements"][value="accuracy-score"]',
      )
      .check();

    // -----------------------------------------------------------------------
    // Radio groups — yes/no fields
    // -----------------------------------------------------------------------
    const yesNoFields = [
      "users-informed",
      "data-usage-lawful",
      "sensitive-data-processed",
      "social-scoring",
      "biometric-identification",
      "license-requirements",
      "security-analysis",
      "organization-responsibility",
      "system-components",
      "data-sharing-third-party",
      "data-sharing-misuse",
      "data-retention",
      "collection-bias",
      "automatic-updates",
      "user-testing",
      "traceability-monitoring",
      "malfunction-planning",
      "system-optimization",
      "decision-making-used",
    ];

    for (const field of yesNoFields) {
      await page
        .locator(`input[type="radio"][name="${field}"][value="yes"]`)
        .check();
    }

    // Radio groups — yes/no/not-applicable fields
    const yesNoNaFields = [
      "reproducible-results",
      "ai-interaction-notification",
      "ai-content-notification",
      "system-explainability",
      "decision-notification",
    ];

    for (const field of yesNoNaFields) {
      await page
        .locator(`input[type="radio"][name="${field}"][value="yes"]`)
        .check();
    }

    // -----------------------------------------------------------------------
    // Select fields
    // -----------------------------------------------------------------------

    // data-availability select
    await page
      .locator('select[name="data-availability"]')
      .selectOption("continuous");

    // decision-making select
    await page
      .locator('select[name="decision-making"]')
      .selectOption("assisted");

    // -----------------------------------------------------------------------
    // Submit the form
    // -----------------------------------------------------------------------
    // The submit button is type="submit" inside form
    await page.locator('form button[type="submit"]').click();

    // -----------------------------------------------------------------------
    // Wait for redirect to results page
    // -----------------------------------------------------------------------
    // URL pattern: /{locale}/results/{uuid}
    await page.waitForURL(/\/en\/results\/[0-9a-f-]{36}/, {
      timeout: 540_000,
    });

    // -----------------------------------------------------------------------
    // Verify results page content
    // -----------------------------------------------------------------------
    // Results page renders a <main> with h1 title
    await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });

    const headingText = await page.locator("main h1").textContent();
    expect(headingText?.trim().length).toBeGreaterThan(0);

    // -----------------------------------------------------------------------
    // Verify PDF download button exists
    // -----------------------------------------------------------------------
    // DownloadPdfButton renders a <button> with Download icon and translation key "report.pdf.download"
    // We match by the SVG download icon's parent button, or by presence of a button in the header area
    const pdfButton = page
      .locator("main button")
      .filter({
        has: page.locator("svg"),
      })
      .first();
    await expect(pdfButton).toBeVisible({ timeout: 10_000 });
  });
});
