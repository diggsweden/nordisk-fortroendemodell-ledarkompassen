/**
 * /print/results/<uuid> — the stored report in its print layout, which
 * `/api/results/[uuid]/pdf` prints to PDF. Reachable by anyone holding the
 * uuid, exactly like the results page itself.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getFormById } from "@/forms";
import { createFormTranslator } from "@/i18n/translator";
import { getAnalysisResult } from "@/lib/get-analysis-result";
import { PrintReport } from "../../print-report";

/**
 * Titled like the results page ("Analysrapport | <form name>"). Chromium
 * writes the document title into the PDF, and this route sits outside the
 * form layout, so it would otherwise get the site-wide product name.
 */
export async function generateMetadata({
  params,
}: PageProps<"/[locale]/print/results/[uuid]">): Promise<Metadata> {
  const { uuid } = await params;
  const [result, locale] = await Promise.all([
    getAnalysisResult(uuid),
    getLocale(),
  ]);
  const form = result && getFormById(result.formId, locale);
  if (!form) return {};

  const t = await createFormTranslator(locale, form.id);
  return {
    title: { absolute: `${t("results.title")} | ${t(form.nameKey)}` },
  };
}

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
