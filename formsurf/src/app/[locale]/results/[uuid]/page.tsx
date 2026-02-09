import { Effect } from "effect";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import Script from "next/script";
import { NextIntlClientProvider } from "next-intl";
import { Suspense } from "react";
import { getFormById } from "@/forms";
import { createFormTranslator, getMergedFormMessages } from "@/i18n/translator";
import { ANALYSIS_CACHE_PROFILE } from "@/lib/cache-profiles";
import { appRuntime } from "@/lib/effect/runtime";
import {
  AnalysisStorageService,
  type StoredAnalysis,
} from "@/lib/effect/services/AnalysisStorageService";

type Props = {
  params: Promise<{
    locale: string;
    uuid: string;
  }>;
};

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

  return appRuntime.runPromise(
    AnalysisStorageService.get(uuid).pipe(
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
      <div className="mb-8 pb-4 border-b border-digg-brown-25 dark:border-digg-brown-100">
        <div className="h-8 w-48 bg-digg-brown-25 dark:bg-digg-brown-100 rounded animate-pulse mb-2" />
        <div className="space-y-1">
          <div className="h-4 w-64 bg-digg-brown-25 dark:bg-digg-brown-100 rounded animate-pulse" />
          <div className="h-4 w-56 bg-digg-brown-25 dark:bg-digg-brown-100 rounded animate-pulse" />
        </div>
      </div>
      <div className="space-y-4">
        <div className="h-32 bg-digg-brown-25 dark:bg-digg-brown-100 rounded animate-pulse" />
        <div className="h-48 bg-digg-brown-25 dark:bg-digg-brown-100 rounded animate-pulse" />
      </div>
    </main>
  );
}

/**
 * Async content component that fetches cached data and handles not-found.
 * Wrapped in Suspense to allow PPR - the shell renders immediately,
 * then this streams in with the cached data.
 */
async function ResultsContent({ params }: { params: Props["params"] }) {
  const { uuid, locale } = await params;
  // Fetch from cached function
  const result = await getAnalysisResult(uuid);

  // Handle not found / expired - renders not-found.tsx with 404 status
  if (!result) {
    notFound();
  }

  // Get form to access ReportComponent
  const form = getFormById(result.formId, locale);
  if (!form?.analysisConfiguration) {
    notFound();
  }

  const { ReportComponent } = form.analysisConfiguration;

  // Load merged messages (global + form-specific) for client components,
  // and a server-side translator for the results page shell
  const [messages, formTranslator] = await Promise.all([
    getMergedFormMessages(locale, result.formId),
    createFormTranslator(locale, result.formId),
  ]);
  const t = (key: string) => formTranslator(`results.${key}`);

  // Parse dates for display
  const createdAt = new Date(result.createdAt);
  const expiresAt = new Date(result.expiresAt);

  return (
    <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
      {/* Report Header */}
      <div className="mb-8 pb-4 border-b border-digg-brown-25 dark:border-digg-brown-100">
        <h1 className="text-2xl font-bold text-digg-black-100 dark:text-digg-white mb-2">
          {t("title")}
        </h1>
        <div className="text-sm text-digg-brown-50 dark:text-digg-brown-50 space-y-1">
          <p>
            {t("generated")}{" "}
            {createdAt.toLocaleDateString(locale, {
              year: "numeric",
              month: "long",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          <p className="text-digg-orange-100 dark:text-digg-orange-50">
            {t("expires")}{" "}
            {expiresAt.toLocaleDateString(locale, {
              year: "numeric",
              month: "long",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>
      </div>

      {/* Form-specific Report Component - wrapped with merged messages */}
      <NextIntlClientProvider messages={messages} locale={locale}>
        <ReportComponent
          report={result.report}
          sources={result.sources}
          locale={locale}
        />
      </NextIntlClientProvider>

      <div id="fortroendemodellen_feedback" />
      {process.env.NODE_ENV === "production" && (
        <Script id="mtm-fortroendemodellen-submit" strategy="afterInteractive">
          {`
            window._mtm = window._mtm || [];
            window._mtm.push({ event: "fortroendemodellen_submit" });
          `}
        </Script>
      )}
    </main>
  );
}

export default function ResultsPage({ params }: Props) {
  return (
    <Suspense fallback={<ResultsSkeleton />}>
      <ResultsContent params={params} />
    </Suspense>
  );
}
