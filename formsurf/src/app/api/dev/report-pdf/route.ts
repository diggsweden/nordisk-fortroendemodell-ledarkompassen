/**
 * GET /api/dev/report-pdf?file=<fixture>.json&locale=<locale>
 *
 * Development-only PDF preview harness. Prints a stored analysis blob —
 * dumped straight out of Valkey — the way `/api/results/[uuid]/pdf` prints a
 * live one: its print page (`/[locale]/print/dev-report`) through Gotenberg,
 * without needing a live report or a round trip through the wizard. The
 * form's report component is resolved from the blob's `formId`.
 *
 * Fixtures live in `dev-reports/` (gitignored) at the app root; dump one with:
 *   scripts/get-report.sh <uuid>            # local docker compose valkey
 *   scripts/get-report.sh --upsun <uuid>    # Upsun
 *
 * The HTML twin of this route is `/dev/report?file=<fixture>.json`.
 *
 * Called without `file`, it lists the fixtures it can render. Returns 404
 * outside development, so it cannot be reached in a deployed environment.
 */

import type { NextRequest } from "next/server";

import { getReportRenderers } from "@/forms/report-renderers";
import { locales, type SupportedLocale } from "@/i18n/routing";
import {
  devPreviewEnabled,
  listFixtures,
  readFixture,
  type StoredAnalysisFixture,
  validateFixtureReport,
} from "@/lib/dev/report-fixtures";
import { runEffect } from "@/lib/effect/runtime";
import { PdfPrintService } from "@/lib/effect/services/PdfPrintService";
import { printPagePath } from "@/lib/pdf/print-path";

export async function GET(request: NextRequest) {
  if (!devPreviewEnabled()) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const params = request.nextUrl.searchParams;
  const requestedFile = params.get("file");

  if (!requestedFile) {
    return Response.json({
      usage: "/api/dev/report-pdf?file=<fixture>.json&locale=<locale>",
      htmlPreview: "/dev/report?file=<fixture>.json",
      locales,
      fixtures: await listFixtures(),
    });
  }

  const locale = (params.get("locale") ?? "en") as SupportedLocale;
  if (!locales.includes(locale)) {
    return Response.json(
      { error: `Unsupported locale. Expected one of: ${locales.join(", ")}` },
      { status: 400 },
    );
  }

  let stored: StoredAnalysisFixture;
  try {
    stored = await readFixture(requestedFile);
  } catch (cause) {
    return Response.json(
      {
        error: `Could not read dev-reports/${requestedFile}`,
        cause: String(cause),
        fixtures: await listFixtures(),
      },
      { status: 404 },
    );
  }

  if (!getReportRenderers(stored.formId)) {
    return Response.json(
      { error: `No report component for form "${stored.formId}"` },
      { status: 404 },
    );
  }

  const validation = validateFixtureReport(stored);
  if (!validation.ok) {
    return Response.json(
      { error: `dev-reports/${requestedFile}: ${validation.error}` },
      { status: 422 },
    );
  }

  const pdf = await runEffect(
    PdfPrintService.use((printer) =>
      printer.printPage(
        printPagePath(
          locale,
          `dev-report?file=${encodeURIComponent(requestedFile)}`,
        ),
      ),
    ),
  );
  return new Response(pdf, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      // Inline so a browser tab reload is the whole iteration loop.
      "Content-Disposition": `inline; filename="dev-${requestedFile}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
