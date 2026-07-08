/**
 * GET /api/results/[uuid]/pdf?locale=sv
 *
 * Generates and streams a PDF of the analysis report.
 * Fetches stored analysis from Valkey, loads translations,
 * and renders using @react-pdf/renderer.
 */

import { Readable } from "node:stream";
import { trace } from "@opentelemetry/api";
import { renderToStream } from "@react-pdf/renderer";
import { Effect, Tracer } from "effect";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { AnalysisReportPDF as AiRiskReportPDF } from "@/forms/ai-risk-assessment/report-pdf";
import type { AnalysisReport } from "@/forms/ai-risk-assessment/report-schema";
import { AnalysisReportPDF as HcgReportPDF } from "@/forms/hcg-self-assessment/report-pdf";
import type { HCGAnalysisReport } from "@/forms/hcg-self-assessment/report-schema";
import { locales, routing, type SupportedLocale } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";
import { SchemaError } from "@/lib/effect/errors";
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

    // Pick the PDF template owned by the form that produced the report.
    // Report is validated before writing to Valkey; the results page
    // renders it first, so corruption would surface there before download.
    const document =
      result.formId === "hcg-self-assessment"
        ? HcgReportPDF({
            report: result.report as HCGAnalysisReport,
            sources: result.sources,
            createdAt: result.createdAt,
            t,
          })
        : AiRiskReportPDF({
            report: result.report as AnalysisReport,
            sources: result.sources,
            createdAt: result.createdAt,
            t,
          });

    // Stream PDF (failures become defects — unexpected/unrecoverable)
    const nodeStream = yield* Effect.promise(() => renderToStream(document));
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

  const handler = requestHandler(uuid, locale);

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

  return appRuntime.runPromise(program);
}
