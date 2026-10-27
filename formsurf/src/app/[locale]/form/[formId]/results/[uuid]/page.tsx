import { Effect } from "effect";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { BetaBadge } from "@/components/brand/beta-badge";
import { FeedbackModal } from "@/components/feedback/feedback-modal";
import { getFormById } from "@/forms";
import { getReportRenderers } from "@/forms/report-renderers";
import { createFormTranslator, getMergedFormMessages } from "@/i18n/translator";
import { ANALYSIS_CACHE_PROFILE } from "@/lib/cache-profiles";
import { runEffect } from "@/lib/effect/runtime";
import {
  AnalysisStorageService,
  type StoredAnalysis,
} from "@/lib/effect/services/AnalysisStorageService";
import { DownloadPdfButton } from "./download-pdf-button";
import { FocusReportHeading } from "./focus-report-heading";
import { ResultsDates } from "./results-dates";

/**
 * Cached data fetching for analysis results.
 *
 * The uuid becomes part of the cache key automatically.
 * When Valkey data expires, the next revalidation returns null,
 * causing the page to 404.
 */
async function getAnalysisResult(uuid: string): Promise<StoredAnalysis | null> {
  "use cache";
  cacheLife(ANALYSIS_CACHE_PROFILE);
  cacheTag(`analysis-${uuid}`);

  return runEffect(
    AnalysisStorageService.use((storage) => storage.get(uuid)).pipe(
      Effect.catchTag("NotFoundError", () => Effect.succeed(null)),
      Effect.catchTag("StorageError", () => Effect.succeed(null)),
    ),
  );
}

/**
 * Loading skeleton for results page.
 */
function ResultsSkeleton() {
  return (
    <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
      <div className="mb-8 pb-4 border-b border-digg-brown-25">
        <div className="h-8 w-48 bg-digg-brown-25 rounded animate-pulse mb-2" />
        <div className="space-y-1">
          <div className="h-4 w-64 bg-digg-brown-25 rounded animate-pulse" />
          <div className="h-4 w-56 bg-digg-brown-25 rounded animate-pulse" />
        </div>
      </div>
      <div className="space-y-4">
        <div className="h-32 bg-digg-brown-25 rounded animate-pulse" />
        <div className="h-48 bg-digg-brown-25 rounded animate-pulse" />
      </div>
    </main>
  );
}

/**
 * Async content component that fetches cached data and handles not-found.
 * Wrapped in Suspense to allow PPR - the shell renders immediately,
 * then this streams in with the cached data.
 */
async function ResultsContent({
  params,
}: Pick<PageProps<"/[locale]/form/[formId]/results/[uuid]">, "params">) {
  const { formId, uuid } = await params;
  const locale = await getLocale();
  // Fetch from cached function
  const result = await getAnalysisResult(uuid);

  // Not found / expired, or a report from another form (e.g. a uuid opened
  // on the wrong form's subdomain) - renders not-found.tsx with 404 status
  if (!result || result.formId !== formId) {
    notFound();
  }

  // Check the form exists and supports this locale, then resolve its renderer
  const form = getFormById(result.formId, locale);
  const renderers = form && getReportRenderers(form.id);
  if (!form?.analysisConfiguration || !renderers) {
    notFound();
  }

  const { ReportComponent } = renderers;

  // Load merged messages (global + form-specific) for client components,
  // and a server-side translator for the results page shell
  const [messages, formTranslator] = await Promise.all([
    getMergedFormMessages(locale, result.formId),
    createFormTranslator(locale, result.formId),
  ]);
  const t = (key: string) => formTranslator(`results.${key}`);

  return (
    <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
      <NextIntlClientProvider messages={messages} locale={locale}>
        {/* Report Header */}
        <div className="mb-8 pb-4 border-b border-digg-brown-25">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <h1
                  id="results-heading"
                  tabIndex={-1}
                  className="text-2xl font-bold text-digg-black-100"
                >
                  {t("title")}
                </h1>
                <BetaBadge />
              </div>
              <FocusReportHeading targetId="results-heading" />
              <div className="text-sm text-digg-brown-100">
                <ResultsDates
                  generatedLabel={t("generated")}
                  expiresLabel={t("expires")}
                  createdAt={result.createdAt}
                  expiresAt={result.expiresAt}
                  locale={locale}
                />
              </div>
            </div>
            <DownloadPdfButton uuid={uuid} locale={locale} />
          </div>
        </div>

        {/* Form-specific Report Component */}
        <ReportComponent
          report={result.report}
          sources={result.sources}
          locale={locale}
          createdAt={result.createdAt}
        />
      </NextIntlClientProvider>

      <FeedbackModal />
    </main>
  );
}

export default function ResultsPage({
  params,
}: PageProps<"/[locale]/form/[formId]/results/[uuid]">) {
  return (
    <Suspense fallback={<ResultsSkeleton />}>
      <ResultsContent params={params} />
    </Suspense>
  );
}
