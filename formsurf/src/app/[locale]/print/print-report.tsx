import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getFormById } from "@/forms";
import { getReportRenderers } from "@/forms/report-renderers";
import { getMergedFormMessages } from "@/i18n/translator";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";

type Props = {
  formId: string;
  report: unknown;
  sources: SourceDocument[];
  createdAt: string;
  locale: string;
};

/**
 * A stored report in its print layout. Keep Suspense (and `loading.tsx`) off
 * the print pages: the PDF is printed without JavaScript, so content streamed
 * in behind a fallback is never swapped in. The pages set `instant = false`
 * only to opt out of the validation that would ask for a boundary.
 */
export async function PrintReport({
  formId,
  report,
  sources,
  createdAt,
  locale,
}: Props) {
  const form = getFormById(formId, locale);
  const renderers = form && getReportRenderers(form.id);
  if (!renderers) notFound();

  const { ReportComponent } = renderers;
  const messages = await getMergedFormMessages(locale, formId);

  return (
    <NextIntlClientProvider messages={messages} locale={locale}>
      <ReportComponent
        report={report}
        sources={sources}
        locale={locale}
        createdAt={createdAt}
        layout="print"
      />
    </NextIntlClientProvider>
  );
}
