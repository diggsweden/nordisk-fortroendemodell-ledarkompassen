import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { getFormById } from "@/forms";
import {
  type StoredAnalysisFixture,
  validateFixtureReport,
} from "./report-fixtures";

/**
 * The e2e contrast fixture is hand-written, not dumped from Valkey, so nothing
 * upstream guarantees it matches the form's report schema. A value outside an
 * enum reaches `t()` in the component as a MISSING_MESSAGE warning rather than
 * a failure, which is how `practiceLevel: "emerging"` shipped.
 */
const FIXTURE_DIR = path.resolve(__dirname, "../../../tests/e2e/fixtures");
const E2E_FIXTURES = [
  "hcg-report-contrast.json",
  "ai-risk-report-contrast.json",
];

async function readE2EFixture(
  file = E2E_FIXTURES[0],
): Promise<StoredAnalysisFixture> {
  return JSON.parse(await readFile(path.join(FIXTURE_DIR, file), "utf8"));
}

describe("validateFixtureReport", () => {
  it.each(E2E_FIXTURES)(
    "accepts the committed e2e fixture %s",
    async (file) => {
      const stored = await readE2EFixture(file);

      const result = validateFixtureReport(stored);

      expect(result).toEqual({ ok: true });
    },
  );

  it("rejects a report value outside the form's enums, naming the path", async () => {
    const stored = await readE2EFixture();
    const report = stored.report as {
      areaAssessments: Array<{ practiceLevel: string }>;
    };
    report.areaAssessments[2].practiceLevel = "emerging";

    const result = validateFixtureReport(stored);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/areaAssessments\.2\.practiceLevel/);
      expect(result.error).toMatch(/expected one of .*"moderate"/);
    }
  });

  it("rejects an unknown form id", () => {
    const result = validateFixtureReport({
      formId: "no-such-form",
      report: {},
      sources: [],
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/no-such-form/);
    }
  });

  it("every form with an analysis pipeline declares its report schema", () => {
    for (const formId of ["hcg-self-assessment", "ai-risk-assessment"]) {
      const form = getFormById(formId);
      expect(form?.analysisConfiguration?.reportSchema).toBeDefined();
    }
  });
});
