/**
 * GET /api/dev/report-pdf?file=<fixture>.json&locale=<locale>
 *
 * Development-only PDF preview harness. Renders a stored analysis blob —
 * dumped straight out of Valkey — through the exact template path used by
 * `/api/results/[uuid]/pdf`, without needing a live report or a round trip
 * through the wizard. The form's own template is resolved from the blob's
 * `formId`, so any form with a `ReportPDF` renders here.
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

import { Readable } from "node:stream";
import { renderToStream } from "@react-pdf/renderer";
import type { NextRequest } from "next/server";

import { getReportRenderers } from "@/forms/report-renderers";
import { locales, type SupportedLocale } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";
import {
  devPreviewEnabled,
  listFixtures,
  readFixture,
  type StoredAnalysisFixture,
  validateFixtureReport,
} from "@/lib/dev/report-fixtures";
import { runEffect } from "@/lib/effect/runtime";
import { PdfPrintService } from "@/lib/effect/services/PdfPrintService";
// Registers Unicode-capable PDF fonts (module side effect).
import "@/lib/pdf/fonts";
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

  const ReportPDF = getReportRenderers(stored.formId)?.ReportPDF;
  if (!ReportPDF) {
    return Response.json(
      { error: `No PDF template for form "${stored.formId}"` },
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

  // Same choice as the real route; `&engine=template` forces the react-pdf
  // template so the two can be compared side by side.
  if (
    getReportRenderers(stored.formId)?.pdfSource === "print-page" &&
    params.get("engine") !== "template"
  ) {
    const pdf = await runEffect(
      PdfPrintService.use((printer) =>
        printer.printPage(
          printPagePath(
            locale,
            `dev-report?file=${encodeURIComponent(requestedFile)}`,
          ),
          {},
        ),
      ),
    );
    return new Response(pdf, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="dev-${requestedFile}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const translator = await createFormTranslator(locale, stored.formId);
  const document = ReportPDF({
    report: stored.report as never,
    sources: stored.sources as never,
    createdAt: stored.createdAt,
    t: (key: string, values?: Record<string, string | number>) =>
      translator(`report.${key}`, values),
  });

  const nodeStream = await renderToStream(document);

  return new Response(
    Readable.toWeb(nodeStream as Readable) as ReadableStream,
    {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        // Inline so a browser tab reload is the whole iteration loop.
        "Content-Disposition": `inline; filename="dev-${requestedFile}.pdf"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
