/**
 * GET /api/results/[uuid]/pdf?locale=sv
 *
 * Generates and streams a PDF of the analysis report.
 * Fetches the stored analysis from Valkey. Forms whose renderers set
 * `pdfSource: "print-page"` are printed from their print page by Gotenberg
 * (PdfPrintService); the rest render their @react-pdf/renderer template.
 */

import { Readable } from "node:stream";
import { trace } from "@opentelemetry/api";
import { renderToStream } from "@react-pdf/renderer";
import { Effect, Tracer } from "effect";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { getReportRenderers } from "@/forms/report-renderers";
import { locales, routing, type SupportedLocale } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";
// Registers Unicode-capable PDF fonts (module side effect) — required for
// locales with Latin Extended characters (e.g. Latvian) in report PDFs.
import "@/lib/pdf/fonts";
import { NotFoundError, SchemaError } from "@/lib/effect/errors";
import { runEffect } from "@/lib/effect/runtime";
import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";
import { PdfPrintService } from "@/lib/effect/services/PdfPrintService";
import { printPagePath } from "@/lib/pdf/print-path";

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

function requestHandler(uuid: string, locale: string, cookie: string | null) {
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
    const analysisStorage = yield* AnalysisStorageService;
    const result = yield* analysisStorage.get(parseResult.data.uuid);

    // Resolve the PDF renderers owned by the form that produced the report.
    // An unknown formId (stale data from a removed form, corruption) is a
    // typed failure — never a silently wrong template.
    const renderers = getReportRenderers(result.formId);
    if (!renderers) {
      return yield* new NotFoundError({
        resource: "Form PDF template",
        id: result.formId,
      });
    }

    // Load translations
    const translator = yield* Effect.promise(() =>
      createFormTranslator(parseResult.data.locale, result.formId),
    );
    const t = (key: string, values?: Record<string, string | number>) =>
      translator(`report.${key}`, values);

    // Build sanitized filename
    const resultsT = (key: string) => translator(`results.${key}`);
    const date = new Date(result.createdAt).toISOString().split("T")[0];
    const rawFilename = `${resultsT("pdfFilename")}-${date}.pdf`;
    const filename = rawFilename.replace(/[^\w.\-\u00C0-\u024F]/g, "_");

    const headers = {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    };

    // The results page's own components, printed by Chromium.
    if (renderers.pdfSource === "print-page") {
      const printer = yield* PdfPrintService;
      const pdf = yield* printer.printPage(
        printPagePath(
          parseResult.data.locale,
          `results/${parseResult.data.uuid}`,
        ),
        cookie ? { cookie } : {},
      );
      return new Response(pdf, { status: 200, headers });
    }

    // Report is validated before writing to Valkey; the results page
    // renders it first, so corruption would surface there before download.
    const document = renderers.ReportPDF({
      report: result.report,
      sources: result.sources,
      createdAt: result.createdAt,
      t,
    });

    // Stream PDF (failures become defects — unexpected/unrecoverable)
    const nodeStream = yield* Effect.promise(() => renderToStream(document));
    const webStream = Readable.toWeb(nodeStream as Readable);

    return new Response(webStream as ReadableStream, { status: 200, headers });
  }).pipe(
    Effect.catchTags({
      SchemaError: () =>
        Effect.succeed(
          Response.json({ error: "Bad request" }, { status: 400 }),
        ),
      NotFoundError: () =>
        Effect.succeed(Response.json({ error: "Not found" }, { status: 404 })),
      StorageError: () =>
        Effect.succeed(
          Response.json({ error: "Service unavailable" }, { status: 503 }),
        ),
      PdfPrintError: (error) =>
        Effect.logError("Printing the report PDF failed", {
          stage: error.stage,
          message: error.message,
          cause: String(error.cause),
        }).pipe(
          Effect.as(
            Response.json({ error: "Service unavailable" }, { status: 503 }),
          ),
        ),
    }),
    Effect.catchDefect((defect) =>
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
// Locale Resolution
// =============================================================================

/**
 * Pick a supported locale from an `Accept-Language` header value.
 *
 * Returns the first matching locale (by base language) or `null` if none of
 * the supported locales appear in the header. We deliberately ignore quality
 * factors (`;q=...`) and rely on header order, which mirrors browser intent
 * for typical clients.
 */
function pickLocaleFromAcceptLanguage(
  header: string | null,
): SupportedLocale | null {
  if (!header) return null;
  const supported = new Set<string>(locales);
  for (const part of header.split(",")) {
    const tag = part.split(";")[0]?.trim().toLowerCase();
    if (!tag) continue;
    const base = tag.split("-")[0];
    if (base && supported.has(base)) {
      return base as SupportedLocale;
    }
  }
  return null;
}

/**
 * Resolve the PDF rendering locale from the request.
 *
 * Order of precedence:
 *   1. `?locale=` query parameter (explicit user choice from the UI).
 *   2. `Accept-Language` request header (browser preference).
 *   3. The site default locale.
 */
function resolveLocale(request: NextRequest): string {
  const queryLocale = request.nextUrl.searchParams.get("locale");
  if (queryLocale) return queryLocale;

  const fromHeader = pickLocaleFromAcceptLanguage(
    request.headers.get("accept-language"),
  );
  if (fromHeader) return fromHeader;

  return routing.defaultLocale;
}

// =============================================================================
// Route Handler
// =============================================================================

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ uuid: string }> },
): Promise<Response> {
  const { uuid } = await params;
  const locale = resolveLocale(request);

  const handler = requestHandler(uuid, locale, request.headers.get("cookie"));

  const spanContext = trace.getActiveSpan()?.spanContext();
  const program = spanContext
    ? handler.pipe(
        Effect.withParentSpan(
          Tracer.externalSpan({
            spanId: spanContext.spanId,
            traceId: spanContext.traceId,
            sampled: (spanContext.traceFlags & 1) !== 0,
          }),
        ),
      )
    : handler;

  return runEffect(program);
}
