/**
 * GET /api/results/[uuid]/pdf?locale=sv
 *
 * Generates and returns a PDF of the analysis report.
 * Fetches stored analysis from Valkey, loads translations,
 * and renders using @react-pdf/renderer.
 */

import { renderToBuffer } from "@react-pdf/renderer";
import { Effect } from "effect";
import { type NextRequest, NextResponse } from "next/server";
import { AnalysisReportPDF } from "@/forms/ai-risk-assessment/report-pdf";
import type { AnalysisReport } from "@/forms/ai-risk-assessment/report-schema";
import { locales } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";
import { appRuntime } from "@/lib/effect/runtime";
import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ uuid: string }> },
) {
  const { uuid } = await params;
  const locale = request.nextUrl.searchParams.get("locale") ?? "sv";

  // Validate locale
  if (!locales.includes(locale as (typeof locales)[number])) {
    return NextResponse.json({ error: "Invalid locale" }, { status: 400 });
  }

  // Fetch stored analysis from Valkey
  const result = await appRuntime.runPromise(
    AnalysisStorageService.get(uuid).pipe(
      Effect.catchTag("NotFoundError", () => Effect.succeed(null)),
      Effect.catchTag("StorageError", () => Effect.succeed(null)),
    ),
  );

  if (!result) {
    return NextResponse.json(
      { error: "Report not found or expired" },
      { status: 404 },
    );
  }

  // Load translations
  const translator = await createFormTranslator(locale, result.formId);
  const t = (key: string) => translator(`report.${key}`);

  // Get localized filename
  const resultsT = (key: string) => translator(`results.${key}`);
  const date = new Date(result.createdAt).toISOString().split("T")[0];
  const filename = `${resultsT("pdfFilename")}-${date}.pdf`;

  // Render PDF to buffer
  const report = result.report as AnalysisReport;
  const buffer = await renderToBuffer(
    AnalysisReportPDF({
      report,
      sources: result.sources,
      createdAt: result.createdAt,
      t,
    }),
  );

  // Return PDF response with download headers
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
