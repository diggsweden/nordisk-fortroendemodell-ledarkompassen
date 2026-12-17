import { expect, test } from "@playwright/test";
import { skipAssistantIntro } from "./helpers/assistant-intro";
import { gotoHydrated } from "./helpers/hydration";

/**
 * E2E: Form fill → submit → wait for analysis → verify results page.
 *
 * The AI risk assessment form is a 6-page wizard (one page per section);
 * forward navigation validates the current page, so each page is filled
 * completely before clicking Next. Only fields on the active page are
 * visible — inactive pages are `hidden` — which is why the fill order
 * follows the page order.
 *
 * Pages: general (5 fields) → legal-ethics (8) → system-info (2) →
 * data-security (8) → model-performance (7) → transparency-control (6).
 * All fields are required except the four text inputs on page 1
 * (ai-system-url is left empty to cover the optional path).
 *
 * After submit the server action redirects to
 * /{locale}/form/{formId}/results/{uuid} (no form subdomain in e2e)
 * (no /en prefix for the default locale — see localePrefix: "as-needed")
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

    const checkYes = (field: string) =>
      page.locator(`input[type="radio"][name="${field}"][value="yes"]`).check();
    // checkbox-group renders Radix checkboxes (role=checkbox buttons), not
    // native inputs — the native input is a hidden mirror that only exists
    // once the option is already checked, so it cannot be clicked.
    const checkBox = (field: string, value: string) =>
      page
        .locator(
          `[data-field-wrapper="${field}"] [role="checkbox"][data-value="${value}"]`,
        )
        .click();
    const nextPage = () => page.getByTestId("wizard-next").click();

    // -----------------------------------------------------------------------
    // Page 1 — General information
    // -----------------------------------------------------------------------
    await page.locator('input[name="organization-number"]').fill("556000-1234");
    await page
      .locator('input[name="organization-name"]')
      .fill("Test Organisation AB");
    await page.locator('input[name="ai-system-name"]').fill("Test AI System");
    // ai-system-url intentionally left empty (optional)
    await checkBox("ai-system-type", "nlp");
    await nextPage();

    // -----------------------------------------------------------------------
    // Page 2 — Legal and ethics
    // -----------------------------------------------------------------------
    await checkBox("affected-groups", "general-public");
    await checkYes("users-informed");
    await checkYes("data-usage-lawful");
    await checkYes("sensitive-data-processed");
    await checkYes("social-scoring");
    await checkYes("biometric-identification");
    await checkBox("system-used-in", "education");
    await checkYes("license-requirements");
    await nextPage();

    // -----------------------------------------------------------------------
    // Page 3 — System information
    // -----------------------------------------------------------------------
    await checkYes("organization-responsibility");
    await checkYes("system-components");
    await nextPage();

    // -----------------------------------------------------------------------
    // Page 4 — Data and information security
    // -----------------------------------------------------------------------
    await checkYes("security-analysis");
    await checkYes("data-sharing-third-party");
    await checkYes("data-sharing-misuse");
    await page
      .locator('select[name="data-availability"]')
      .selectOption("continuous");
    await checkBox("data-storage", "own-servers");
    await checkBox("data-protection-methods", "encryption");
    await checkYes("data-retention");
    await checkYes("collection-bias");
    await nextPage();

    // -----------------------------------------------------------------------
    // Page 5 — Model and performance
    // -----------------------------------------------------------------------
    await checkYes("automatic-updates");
    await checkYes("reproducible-results");
    await checkBox("training-measurements", "accuracy-score");
    await checkYes("user-testing");
    await checkYes("traceability-monitoring");
    await checkYes("malfunction-planning");
    await checkYes("system-optimization");
    await nextPage();

    // -----------------------------------------------------------------------
    // Page 6 — Transparency and control
    // -----------------------------------------------------------------------
    await checkYes("ai-interaction-notification");
    await checkYes("ai-content-notification");
    await checkYes("decision-making-used");
    await checkYes("system-explainability");
    await page
      .locator('select[name="decision-making"]')
      .selectOption("assisted");
    await checkYes("decision-notification");

    // -----------------------------------------------------------------------
    // Submit the form — the submit button renders only on the last page
    // -----------------------------------------------------------------------
    // Not `form button[type="submit"]` — the chat composer's send button is
    // also a submit inside a form, so that matches two elements.
    await page.getByTestId("wizard-submit").click();

    // -----------------------------------------------------------------------
    // Wait for redirect to results page
    // -----------------------------------------------------------------------
    // URL pattern: /{locale}/form/{formId}/results/{uuid} — but `localePrefix: "as-needed"`
    // with `defaultLocale: "en"` (src/i18n/routing.ts) strips the prefix for
    // English, so the real URL is /form/{formId}/results/{uuid}. Accept both.
    await page.waitForURL(/\/(en\/)?form\/[^/]+\/results\/[0-9a-f-]{36}/, {
      timeout: 540_000,
    });

    // -----------------------------------------------------------------------
    // Verify results page content
    // -----------------------------------------------------------------------
    // Results page renders a <main> with an h1 title. The report body carries
    // its own h1s (the page chrome's "Analysis Report" plus the report's own
    // title), so `main h1` matches several — take the first rather than
    // tripping strict mode.
    const reportHeading = page.locator("main h1").first();
    await expect(reportHeading).toBeVisible({ timeout: 30_000 });

    const headingText = await reportHeading.textContent();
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
