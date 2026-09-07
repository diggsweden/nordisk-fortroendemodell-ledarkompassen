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
 *   upsun ssh -- 'valkey-cli ... get analysis:<uuid>' > dev-reports/<name>.json
 *
 * Called without `file`, it lists the fixtures it can render. Returns 404
 * outside development, so it cannot be reached in a deployed environment.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { renderToStream } from "@react-pdf/renderer";
import type { NextRequest } from "next/server";

import { getReportRenderers } from "@/forms/report-renderers";
import { locales, type SupportedLocale } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";
// Registers Unicode-capable PDF fonts (module side effect).
import "@/lib/pdf/fonts";

const FIXTURE_DIR = path.join(process.cwd(), "dev-reports");

type StoredAnalysis = {
  formId: string;
  report: unknown;
  sources: unknown;
  createdAt: string;
};

async function readFixture(file: string): Promise<StoredAnalysis> {
  return JSON.parse(await fs.readFile(path.join(FIXTURE_DIR, file), "utf8"));
}

/** Every fixture in `dev-reports/`, with the form each one renders as. */
async function listFixtures() {
  const files = (await fs.readdir(FIXTURE_DIR)).filter((name) =>
    name.endsWith(".json"),
  );

  return Promise.all(
    files.map(async (file) => {
      try {
        const { formId, createdAt } = await readFixture(file);
        return {
          file,
          formId,
          createdAt,
          hasTemplate: Boolean(getReportRenderers(formId)?.ReportPDF),
          url: `/api/dev/report-pdf?file=${encodeURIComponent(file)}`,
        };
      } catch (cause) {
        return { file, error: String(cause) };
      }
    }),
  );
}

export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const params = request.nextUrl.searchParams;
  const requestedFile = params.get("file");

  if (!requestedFile) {
    return Response.json({
      usage: "/api/dev/report-pdf?file=<fixture>.json&locale=<locale>",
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

  // Basename-only: the fixture directory is the boundary, no traversal out.
  const file = path.basename(requestedFile);

  let stored: StoredAnalysis;
  try {
    stored = await readFixture(file);
  } catch (cause) {
    return Response.json(
      {
        error: `Could not read dev-reports/${file}`,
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
        "Content-Disposition": `inline; filename="dev-${file}.pdf"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
