/**
 * GET /api/results/[uuid]/pdf?locale=sv
 *
 * A PDF of the analysis report: the report's print page
 * (`/[locale]/print/results/[uuid]`, the results page's own component in its
 * print layout), printed by Gotenberg's Chromium (PdfPrintService).
 */

import { trace } from "@opentelemetry/api";
import { Effect, Tracer } from "effect";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { getFormById } from "@/forms";
import { getReportRenderers } from "@/forms/report-renderers";
import { locales, routing, type SupportedLocale } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";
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
    const analysisStorage = yield* AnalysisStorageService;
    const result = yield* analysisStorage.get(parseResult.data.uuid);

    // An unknown formId (stale data from a removed form, corruption) has no
    // report component to print: a typed failure, not a broken print page.
    if (!getReportRenderers(result.formId)) {
      return yield* new NotFoundError({
        resource: "Form report renderer",
        id: result.formId,
      });
    }

    // A form may lack some site locales (HCG has no lv). The report has no
    // text in that language, and the translator would throw.
    if (!getFormById(result.formId, parseResult.data.locale)) {
      return yield* new NotFoundError({
        resource: "Form locale",
        id: `${result.formId}/${parseResult.data.locale}`,
      });
    }

    const translator = yield* Effect.promise(() =>
      createFormTranslator(parseResult.data.locale, result.formId),
    );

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

    const printer = yield* PdfPrintService;
    const pdf = yield* printer.printPage(
      printPagePath(
        parseResult.data.locale,
        `results/${parseResult.data.uuid}`,
      ),
    );
    return new Response(pdf, { status: 200, headers });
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

  return runEffect(program);
}
