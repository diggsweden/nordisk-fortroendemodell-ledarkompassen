import { mkdir, readFile, writeFile } from "node:fs/promises";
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
 * form, listed in `REPORT_FIXTURES`. List-valued fields (areas, risks,
 * recommendations) are shaped so every enum member appears at least once;
 * fields that hold a single value per report cannot be, so each such field
 * gets `variants`: the same fixture with that field patched, one rendering
 * per remaining enum member. A colour branch the component allows but no
 * fixture reaches is a branch axe never measures.
 *
 * Against a production-like server (PLAYWRIGHT_BASE_URL) the route 404s and
 * the calling test is skipped — except on CI, where the dev server must serve
 * it and a 404 is a failure, not a skip.
 */
export type ReportVariant = {
  /** Shown in the test title. */
  name: string;
  /** Dotted paths inside `report`, each set to the given enum member. */
  patch: Readonly<Record<string, string>>;
};

export const REPORT_FIXTURES = [
  {
    name: "hcg-self-assessment",
    fixture: "hcg-report-contrast.json",
    // `assessmentSummary.overallLevel` (practiceLevelColors); the fixture
    // itself carries "partial".
    variants: [
      {
        name: "overallLevel=early",
        patch: { "assessmentSummary.overallLevel": "early" },
      },
      {
        name: "overallLevel=moderate",
        patch: { "assessmentSummary.overallLevel": "moderate" },
      },
      {
        name: "overallLevel=advanced",
        patch: { "assessmentSummary.overallLevel": "advanced" },
      },
    ],
  },
  {
    name: "ai-risk-assessment",
    fixture: "ai-risk-report-contrast.json",
    // `executiveSummary.complianceLevel` and `gdprCompliance.status`
    // (statusColors) and `euAiAct.riskCategory` (aiActRiskColors); the
    // fixture itself carries non-compliant / non-compliant / unacceptable.
    variants: [
      {
        name: "compliant, minimal",
        patch: {
          "executiveSummary.complianceLevel": "compliant",
          "regulatoryAlignment.gdprCompliance.status": "compliant",
          "regulatoryAlignment.euAiAct.riskCategory": "minimal",
        },
      },
      {
        name: "partial, limited",
        patch: {
          "executiveSummary.complianceLevel": "partial",
          "regulatoryAlignment.gdprCompliance.status": "partial",
          "regulatoryAlignment.euAiAct.riskCategory": "limited",
        },
      },
      {
        name: "requires-review, high",
        patch: {
          "executiveSummary.complianceLevel": "requires-review",
          "regulatoryAlignment.gdprCompliance.status": "requires-review",
          "regulatoryAlignment.euAiAct.riskCategory": "high",
        },
      },
    ],
  },
] as const satisfies readonly {
  name: string;
  fixture: string;
  variants: readonly ReportVariant[];
}[];

/**
 * Set `report.<dotted>` to `value`. Throws when the path does not already
 * exist, so a renamed schema field fails the test instead of silently
 * rendering the unpatched fixture.
 */
function setPath(
  report: Record<string, unknown>,
  dotted: string,
  value: string,
) {
  const keys = dotted.split(".");
  let cursor = report;
  for (const key of keys.slice(0, -1)) {
    const next = cursor[key];
    if (typeof next !== "object" || next === null) {
      throw new Error(`fixture patch ${dotted}: "${key}" is not an object`);
    }
    cursor = next as Record<string, unknown>;
  }
  const last = keys[keys.length - 1];
  if (!(last in cursor)) {
    throw new Error(`fixture patch ${dotted}: no such field in the fixture`);
  }
  cursor[last] = value;
}

export async function openReportPreview(
  page: Page,
  fixture: string,
  variant?: ReportVariant,
) {
  const dir = path.join(process.cwd(), "dev-reports");
  await mkdir(dir, { recursive: true });

  const source = await readFile(
    path.join(import.meta.dirname, "..", "fixtures", fixture),
    "utf8",
  );
  let file = fixture;
  let contents = source;
  if (variant) {
    const stored = JSON.parse(source) as { report: Record<string, unknown> };
    for (const [dotted, value] of Object.entries(variant.patch)) {
      setPath(stored.report, dotted, value);
    }
    const slug = variant.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    file = fixture.replace(/\.json$/, `.${slug}.json`);
    contents = JSON.stringify(stored);
  }
  await writeFile(path.join(dir, file), contents);

  const response = await page.goto(`/dev/report?file=${file}`);
  const status = response?.status();
  test.skip(
    !process.env.CI && status === 404,
    "/dev/report is development-only",
  );
  expect(
    status,
    "/dev/report must load; axe on an error page proves nothing",
  ).toBe(200);
  await page.waitForLoadState("networkidle");

  // Guard against auditing an error page and calling it clean: the route
  // falls back to its fixture index (h1 "Dev report preview") when the file
  // cannot be read or fails the form's report schema.
  await expect(page.locator("h1").first()).not.toHaveText(
    /couldn.t load|dev report preview/i,
  );
}
