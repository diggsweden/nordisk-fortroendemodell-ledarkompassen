/**
 * /print/results/<uuid> — the stored report in its print layout, which
 * `/api/results/[uuid]/pdf` prints to PDF. Reachable by anyone holding the
 * uuid, exactly like the results page itself.
 */

import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getAnalysisResult } from "@/lib/get-analysis-result";
import { PrintReport } from "../../print-report";

// No Suspense here, on purpose (see PrintReport). `instant = false` opts the
// page out of instant-navigation validation, which would ask for a boundary
// around the runtime data it reads; it does not stop streaming.
// PdfPrintService refuses a page that streamed a fallback.
export const instant = false;

export default async function PrintResultsPage({
  params,
}: PageProps<"/[locale]/print/results/[uuid]">) {
  const { uuid } = await params;
  const [result, locale] = await Promise.all([
    getAnalysisResult(uuid),
    getLocale(),
  ]);
  if (!result) notFound();

  return (
    <PrintReport
      formId={result.formId}
      report={result.report}
      sources={result.sources}
      createdAt={result.createdAt}
      locale={locale}
    />
  );
}
