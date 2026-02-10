/**
 * GET /api/results/[uuid]/pdf?locale=sv
 *
 * Generates and returns a PDF of the analysis report.
 * Fetches stored analysis from Valkey, loads translations,
 * and renders using @react-pdf/renderer.
 */

import { renderToBuffer } from "@react-pdf/renderer";
import { Effect } from "effect";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { AnalysisReportPDF } from "@/forms/ai-risk-assessment/report-pdf";
import { analysisReportSchema } from "@/forms/ai-risk-assessment/report-schema";
import { locales } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";
import {
  type NotFoundError,
  SchemaError,
  type StorageError,
  ValidationError,
} from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";

// =============================================================================
// Request Handler
// =============================================================================

function requestHandler(uuid: string, locale: string) {
  return Effect.gen(function* () {
    // Validate UUID
    const uuidResult = z.uuid().safeParse(uuid);
    if (!uuidResult.success) {
      return yield* new ValidationError({
        field: "uuid",
        message: "Invalid UUID",
        value: uuid,
      });
    }

    // Validate locale
    if (!locales.includes(locale as (typeof locales)[number])) {
      return yield* new ValidationError({
        field: "locale",
        message: "Invalid locale",
        value: locale,
      });
    }

    // Fetch stored analysis from Valkey
    const result = yield* AnalysisStorageService.get(uuidResult.data);

    // Validate report structure
    const reportResult = analysisReportSchema.safeParse(result.report);
    if (!reportResult.success) {
      const issues = reportResult.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      return yield* new SchemaError({
        schema: "AnalysisReport",
        message: "Stored report has invalid structure",
        issues,
      });
    }
    const report = reportResult.data;

    // Load translations
    const translator = yield* Effect.promise(() =>
      createFormTranslator(locale, result.formId),
    );
    const t = (key: string) => translator(`report.${key}`);

    // Build sanitized filename
    const resultsT = (key: string) => translator(`results.${key}`);
    const date = new Date(result.createdAt).toISOString().split("T")[0];
    const rawFilename = `${resultsT("pdfFilename")}-${date}.pdf`;
    const filename = rawFilename.replace(/[^\w.\-\u00C0-\u024F]/g, "_");

    // Render PDF to buffer (failures become defects — unexpected/unrecoverable)
    const buffer = yield* Effect.promise(() =>
      renderToBuffer(
        AnalysisReportPDF({
          report,
          sources: result.sources,
          createdAt: result.createdAt,
          t,
        }),
      ),
    );

    return new Response(new Uint8Array(buffer), {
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
      ValidationError: (e: ValidationError) =>
        Effect.logWarning("Validation error", {
          field: e.field,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message, field: e.field },
              { status: 400 },
            ),
          ),
        ),
      SchemaError: (e: SchemaError) =>
        Effect.logWarning("Schema validation error", {
          schema: e.schema,
          issues: e.issues,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message, issues: e.issues },
              { status: 400 },
            ),
          ),
        ),
      NotFoundError: (e: NotFoundError) =>
        Effect.logWarning("Report not found", {
          resource: e.resource,
          id: e.id,
        }).pipe(
          Effect.as(
            Response.json(
              { error: `${e.resource} not found` },
              { status: 404 },
            ),
          ),
        ),
      StorageError: (e: StorageError) =>
        Effect.logError("Storage error", {
          operation: e.operation,
          key: e.key,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              { error: "Storage service unavailable", code: "STORAGE_ERROR" },
              { status: 503 },
            ),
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
