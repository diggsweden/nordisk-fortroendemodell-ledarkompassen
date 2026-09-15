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
 * committed copy under `fixtures/` is the source of truth. One fixture per
 * form, listed in `REPORT_FIXTURES`; each is shaped so every colour branch
 * in its report component renders at least once. Against a
 * production-like server (PLAYWRIGHT_BASE_URL) the route 404s and the calling
 * test is skipped.
 */
export const REPORT_FIXTURES = [
  { name: "hcg-self-assessment", fixture: "hcg-report-contrast.json" },
  { name: "ai-risk-assessment", fixture: "ai-risk-report-contrast.json" },
] as const;

export async function openReportPreview(page: Page, fixture: string) {
  const dir = path.join(process.cwd(), "dev-reports");
  await mkdir(dir, { recursive: true });
  await copyFile(
    path.join(import.meta.dirname, "..", "fixtures", fixture),
    path.join(dir, fixture),
  );

  const response = await page.goto(`/dev/report?file=${fixture}`);
  test.skip(response?.status() === 404, "/dev/report is development-only");
  await page.waitForLoadState("networkidle");

  // Guard against auditing an error page and calling it clean: the route
  // falls back to its fixture index (h1 "Dev report preview") when the file
  // cannot be read or fails the form's report schema.
  await expect(page.locator("h1").first()).not.toHaveText(
    /couldn.t load|dev report preview/i,
  );
}
