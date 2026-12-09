/**
 * Shared plumbing for the dev report preview harnesses.
 *
 * A stored analysis expires out of Valkey, so iterating on report rendering
 * against a live UUID is a race. `scripts/get-report.sh` dumps the blob to
 * `dev-reports/` (gitignored) instead, and both preview surfaces —
 * `/dev/report` (HTML) and `/api/dev/report-pdf` (PDF) — render fixtures from
 * there, forever, with no round trip through the wizard.
 */

import "server-only";

import fs from "node:fs/promises";
import path from "node:path";

import { getFormById } from "@/forms";
import { getReportRenderers } from "@/forms/report-renderers";

/** Fixture directory, at the app root. */
export const FIXTURE_DIR = path.join(process.cwd(), "dev-reports");

/** The shape `AnalysisStorageService` stores, as dumped by `get-report.sh`. */
export type StoredAnalysisFixture = {
  formId: string;
  report: unknown;
  sources: unknown;
  createdAt: string;
  expiresAt?: string;
};

/** True only in development — both preview routes 404 otherwise. */
export function devPreviewEnabled(): boolean {
  return process.env.NODE_ENV === "development";
}

/**
 * Read one fixture by name.
 *
 * @param file - Fixture filename; only its basename is used, so the fixture
 *   directory is the boundary and no traversal escapes it.
 */
export async function readFixture(
  file: string,
): Promise<StoredAnalysisFixture> {
  return JSON.parse(
    await fs.readFile(path.join(FIXTURE_DIR, path.basename(file)), "utf8"),
  );
}

export type FixtureValidation = { ok: true } | { ok: false; error: string };

/**
 * Check a fixture's report against its form's `reportSchema`.
 *
 * Fixtures are hand-edited or dumped from an older pipeline, so nothing
 * upstream guarantees the shape. Without this, a value outside an enum only
 * surfaces as a MISSING_MESSAGE warning from `t()` deep inside the renderer.
 */
export function validateFixtureReport(
  stored: StoredAnalysisFixture,
): FixtureValidation {
  const schema = getFormById(stored.formId)?.analysisConfiguration
    ?.reportSchema;
  if (!schema) {
    return {
      ok: false,
      error: `No report schema for form "${stored.formId}"`,
    };
  }

  const result = schema.safeParse(stored.report);
  if (result.success) {
    return { ok: true };
  }

  const issues = result.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  return { ok: false, error: `Report does not match schema — ${issues}` };
}

export type FixtureListing = {
  file: string;
  formId?: string;
  createdAt?: string;
  /** Whether the form has a report component (rendered as HTML and printed to PDF). */
  hasPdf?: boolean;
  hasHtml?: boolean;
  htmlUrl: string;
  pdfUrl: string;
  error?: string;
};

/** Every fixture in `dev-reports/`, with the form each one renders as. */
export async function listFixtures(): Promise<FixtureListing[]> {
  let files: string[];
  try {
    files = (await fs.readdir(FIXTURE_DIR)).filter((name) =>
      name.endsWith(".json"),
    );
  } catch {
    // No dev-reports/ yet — nothing dumped on this machine.
    return [];
  }

  return Promise.all(
    files.sort().map(async (file) => {
      const urls = {
        file,
        htmlUrl: `/dev/report?file=${encodeURIComponent(file)}`,
        pdfUrl: `/api/dev/report-pdf?file=${encodeURIComponent(file)}`,
      };

      try {
        const { formId, createdAt } = await readFixture(file);
        const renderers = getReportRenderers(formId);
        return {
          ...urls,
          formId,
          createdAt,
          hasPdf: Boolean(renderers?.ReportComponent),
          hasHtml: Boolean(renderers?.ReportComponent),
        };
      } catch (cause) {
        return { ...urls, error: String(cause) };
      }
    }),
  );
}
