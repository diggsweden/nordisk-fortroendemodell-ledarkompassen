/**
 * /print/dev-report?file=<fixture>.json  (development only)
 *
 * A `dev-reports/` fixture in its print layout — what `/api/dev/report-pdf`
 * prints for forms whose PDF comes from the print page.
 */

import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import {
  devPreviewEnabled,
  readFixture,
  validateFixtureReport,
} from "@/lib/dev/report-fixtures";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { PrintReport } from "../print-report";

// No Suspense here, on purpose (see PrintReport). `instant = false` opts the
// page out of instant-navigation validation, which would ask for a boundary
// around the runtime data it reads; it does not stop streaming.
// PdfPrintService refuses a page that streamed a fallback.
export const instant = false;

export default async function PrintDevReportPage({
  searchParams,
}: PageProps<"/[locale]/print/dev-report">) {
  if (!devPreviewEnabled()) notFound();

  const { file } = await searchParams;
  if (typeof file !== "string") notFound();

  const stored = await readFixture(file).catch(() => null);
  if (!stored || !validateFixtureReport(stored).ok) notFound();

  return (
    <PrintReport
      formId={stored.formId}
      report={stored.report}
      sources={stored.sources as SourceDocument[]}
      createdAt={stored.createdAt}
      locale={await getLocale()}
    />
  );
}
