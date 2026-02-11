/**
 * GET /api/results/[uuid]/pdf?locale=sv
 *
 * Generates and streams a PDF of the analysis report.
 * Fetches stored analysis from Valkey, loads translations,
 * and renders using @react-pdf/renderer.
 */

import { Readable } from "node:stream";
import { renderToStream } from "@react-pdf/renderer";
import { Effect } from "effect";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { AnalysisReportPDF } from "@/forms/ai-risk-assessment/report-pdf";
import type { AnalysisReport } from "@/forms/ai-risk-assessment/report-schema";
import { locales } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";
import {
  type NotFoundError,
  SchemaError,
  type StorageError,
} from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";

// =============================================================================
// Request Schema
// =============================================================================

const PdfRequestSchema = z.object({
  uuid: z.uuid(),
  locale: z.enum(locales),
});

// =============================================================================
// Request Handler
// =============================================================================

function requestHandler(uuid: string, locale: string) {
  return Effect.gen(function* () {
    // Validate request parameters
    const parseResult = PdfRequestSchema.safeParse({ uuid, locale });
    if (!parseResult.success) {
      const issues = parseResult.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      return yield* new SchemaError({
        schema: "PdfRequest",
        message: "Invalid request",
        issues,
      });
    }

    // Fetch stored analysis from Valkey
    const result = yield* AnalysisStorageService.get(parseResult.data.uuid);

    // Report is validated before writing to Valkey; the results page
    // renders it first, so corruption would surface there before download.
    const report = result.report as AnalysisReport;

    // Load translations
    const translator = yield* Effect.promise(() =>
      createFormTranslator(parseResult.data.locale, result.formId),
    );
    const t = (key: string) => translator(`report.${key}`);

    // Build sanitized filename
    const resultsT = (key: string) => translator(`results.${key}`);
    const date = new Date(result.createdAt).toISOString().split("T")[0];
    const rawFilename = `${resultsT("pdfFilename")}-${date}.pdf`;
    const filename = rawFilename.replace(/[^\w.\-\u00C0-\u024F]/g, "_");

    // Stream PDF (failures become defects — unexpected/unrecoverable)
    const nodeStream = yield* Effect.promise(() =>
      renderToStream(
        AnalysisReportPDF({
          report,
          sources: result.sources,
          createdAt: result.createdAt,
          t,
        }),
      ),
    );
    const webStream = Readable.toWeb(nodeStream as Readable);

    return new Response(webStream as ReadableStream, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  }).pipe(
    Effect.withSpan("pdf.request", {
      attributes: { method: "GET", path: "/api/results/pdf" },
    }),
    Effect.annotateLogs({ endpoint: "/api/results/pdf" }),
    Effect.catchTags({
      SchemaError: (e: SchemaError) =>
        Effect.logWarning("Schema validation error", {
          schema: e.schema,
          issues: e.issues,
        }).pipe(
          Effect.as(Response.json({ error: "Bad request" }, { status: 400 })),
        ),
      NotFoundError: (e: NotFoundError) =>
        Effect.logWarning("Report not found", {
          resource: e.resource,
          id: e.id,
        }).pipe(
          Effect.as(Response.json({ error: "Not found" }, { status: 404 })),
        ),
      StorageError: (e: StorageError) =>
        Effect.logError("Storage error", {
          operation: e.operation,
          key: e.key,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json({ error: "Service unavailable" }, { status: 503 }),
          ),
        ),
    }),
    Effect.catchAllDefect((defect) =>
      Effect.logError("Unexpected error in PDF generation", {
        defect: String(defect),
      }).pipe(
        Effect.as(
          Response.json({ error: "Internal server error" }, { status: 500 }),
        ),
      ),
    ),
  );
}

// =============================================================================
// Route Handler
// =============================================================================

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ uuid: string }> },
): Promise<Response> {
  const { uuid } = await params;
  const locale = request.nextUrl.searchParams.get("locale") ?? "sv";

  return appRuntime.runPromise(requestHandler(uuid, locale));
}
