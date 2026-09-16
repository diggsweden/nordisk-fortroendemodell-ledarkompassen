/**
 * GET /dev/report?file=<fixture>.json  (development only)
 *
 * HTML twin of `/api/dev/report-pdf`. Renders a stored analysis dumped out of
 * Valkey (`scripts/get-report.sh`) through the same `ReportComponent` the real
 * results page uses, so the on-screen report can be iterated on after the
 * stored analysis has expired — which is exactly when a live
 * `/results/<uuid>` URL stops working.
 *
 * The locale comes from the route segment: `/sv/dev/report?file=…`.
 *
 * Called without `file`, it lists the fixtures it can render, with links to
 * both the HTML and PDF view of each.
 */

import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";

import { getFormById } from "@/forms";
import { getReportRenderers } from "@/forms/report-renderers";
import { createFormTranslator, getMergedFormMessages } from "@/i18n/translator";
import {
  devPreviewEnabled,
  type FixtureListing,
  listFixtures,
  readFixture,
  type StoredAnalysisFixture,
  validateFixtureReport,
} from "@/lib/dev/report-fixtures";

// Bypass instant navigation validation - this is a dev only route.
export const instant = false;

/** Fixture picker, shown when no `file` is given (or one cannot be read). */
async function FixtureIndex({ notice }: { notice?: string }) {
  const fixtures = await listFixtures();

  return (
    <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
      <h1 className="text-2xl font-bold text-digg-black-100 mb-2">
        Dev report preview
      </h1>
      <p className="text-sm text-digg-brown-100 mb-6">
        Fixtures in <code>dev-reports/</code>. Dump one with{" "}
        <code>scripts/get-report.sh &lt;uuid&gt;</code>.
      </p>

      {notice ? (
        <p className="mb-6 text-sm text-digg-error-text">{notice}</p>
      ) : null}

      {fixtures.length === 0 ? (
        <p className="text-sm text-digg-brown-100">No fixtures yet.</p>
      ) : (
        <ul className="space-y-3">
          {fixtures.map((fixture: FixtureListing) => (
            <li
              key={fixture.file}
              className="border border-digg-brown-25 rounded p-3"
            >
              <div className="font-medium text-digg-black-100">
                {fixture.file}
              </div>
              <div className="text-sm text-digg-brown-100">
                {fixture.error ?? `${fixture.formId} · ${fixture.createdAt}`}
              </div>
              <div className="mt-2 flex gap-4 text-sm">
                {fixture.hasHtml ? (
                  <a className="underline" href={fixture.htmlUrl}>
                    HTML
                  </a>
                ) : null}
                {fixture.hasPdf ? (
                  <a className="underline" href={fixture.pdfUrl}>
                    PDF
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

export default async function DevReportPage({
  searchParams,
}: {
  searchParams: Promise<{ file?: string }>;
}) {
  if (!devPreviewEnabled()) {
    notFound();
  }

  const { file } = await searchParams;
  if (!file) {
    return <FixtureIndex />;
  }

  let stored: StoredAnalysisFixture;
  try {
    stored = await readFixture(file);
  } catch (cause) {
    return (
      <FixtureIndex notice={`Could not read dev-reports/${file}: ${cause}`} />
    );
  }

  const locale = await getLocale();

  // The form still has to exist and support this locale — same gate as the
  // real results page, so a stale fixture fails here rather than mid-render.
  const form = getFormById(stored.formId, locale);
  const renderers = form && getReportRenderers(form.id);
  if (!renderers?.ReportComponent) {
    return (
      <FixtureIndex
        notice={`No HTML report renderer for form "${stored.formId}" in locale "${locale}"`}
      />
    );
  }

  // Fail loud on a hand-edited or outdated fixture instead of letting bad
  // enum values reach the renderer as MISSING_MESSAGE warnings.
  const validation = validateFixtureReport(stored);
  if (!validation.ok) {
    return <FixtureIndex notice={`dev-reports/${file}: ${validation.error}`} />;
  }

  const { ReportComponent } = renderers;
  const [messages, formTranslator] = await Promise.all([
    getMergedFormMessages(locale, stored.formId),
    createFormTranslator(locale, stored.formId),
  ]);
  const t = (key: string) => formTranslator(`results.${key}`);

  return (
    <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
      <NextIntlClientProvider messages={messages} locale={locale}>
        <div className="mb-8 pb-4 border-b border-digg-brown-25">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-2xl font-bold text-digg-black-100 mb-2">
                {t("title")}
              </h1>
              <p className="text-sm text-digg-brown-100">
                {file} · {stored.formId} · {locale}
              </p>
            </div>
            <a
              className="text-sm underline"
              href={`/api/dev/report-pdf?file=${encodeURIComponent(file)}&locale=${locale}`}
            >
              PDF view
            </a>
          </div>
        </div>

        <ReportComponent
          report={stored.report}
          sources={stored.sources as never}
          locale={locale}
          createdAt={stored.createdAt}
        />
      </NextIntlClientProvider>
    </main>
  );
}
