import { expect, test } from "@playwright/test";
import { skipAssistantIntro } from "./helpers/assistant-intro";
import { axe, formatViolations, noteIncomplete } from "./helpers/axe";
import { gotoHydrated } from "./helpers/hydration";
import { PRODUCT_PAGES } from "./helpers/product-pages";
import { openReportPreview } from "./helpers/report-preview";

/**
 * axe-core on its defaults, on the pages as the browser actually renders them.
 *
 * `color-contrast.spec.ts` measures our palette; this spec runs the rest of
 * the ruleset (labels, roles, landmarks, ARIA validity, structure) that a
 * token-level assertion cannot express. Both run against the same route list.
 */
test.describe("axe-core defaults", { tag: "@a11y" }, () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  for (const { name, path } of PRODUCT_PAGES) {
    test(`${name} has no violations`, async ({ page }) => {
      await skipAssistantIntro(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");

      const results = await axe(page).analyze();
      noteIncomplete(results);
      expect(results.violations, formatViolations(results.violations)).toEqual(
        [],
      );
    });
  }

  /**
   * The wizard with its validation errors shown. The error banner and the
   * per-field messages only exist in this state, and they are the most
   * safety-critical text in the product (HCG-50).
   */
  test("wizard with validation errors has no violations", async ({ page }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/form/hcg-self-assessment/form");

    await page.getByTestId("wizard-next").click();
    await expect(
      page.getByText("This field is required").first(),
    ).toBeVisible();

    const results = await axe(page).analyze();
    noteIncomplete(results);
    expect(results.violations, formatViolations(results.violations)).toEqual(
      [],
    );
  });

  /** The analysis report, rendered through the dev preview. */
  test("the analysis report has no violations", async ({ page }) => {
    await openReportPreview(page);

    const results = await axe(page).analyze();
    noteIncomplete(results);
    expect(results.violations, formatViolations(results.violations)).toEqual(
      [],
    );
  });
});
