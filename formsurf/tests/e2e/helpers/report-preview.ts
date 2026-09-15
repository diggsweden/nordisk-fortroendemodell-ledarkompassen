import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";

/**
 * Open the analysis report through the development preview route.
 *
 * The report components carry most of the status colours and are the one
 * surface a normal run never reaches — a live /results/<uuid> needs
 * credentials, a wizard submission and an unexpired Valkey entry.
 *
 * The fixture is copied into `dev-reports/`, which is gitignored, so the
 * committed copy under `fixtures/` is the source of truth. Against a
 * production-like server (PLAYWRIGHT_BASE_URL) the route 404s and the calling
 * test is skipped.
 */
export async function openReportPreview(
  page: Page,
  fixture = "report-contrast.json",
) {
  const dir = path.join(process.cwd(), "dev-reports");
  await mkdir(dir, { recursive: true });
  await copyFile(
    path.join(import.meta.dirname, "..", "fixtures", fixture),
    path.join(dir, fixture),
  );

  const response = await page.goto(`/dev/report?file=${fixture}`);
  test.skip(response?.status() === 404, "/dev/report is development-only");
  await page.waitForLoadState("networkidle");

  // Guard against auditing an error page and calling it clean.
  await expect(page.locator("h1").first()).not.toHaveText(/couldn.t load/i);
}
