import { Effect } from "effect";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormById } from "@/forms";
import { appRuntime } from "@/lib/effect/runtime";
import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";

type Props = {
  params: Promise<{
    locale: string;
    uuid: string;
  }>;
};

export default async function ResultsPage({ params }: Props) {
  // Signal that this page requires request-time data.
  // This opts out of prerendering and ensures notFound() returns 404.
  await connection();

  const { uuid, locale } = await params;

  // Fetch from Valkey - returns null if not found or expired
  const result = await appRuntime.runPromise(
    AnalysisStorageService.get(uuid).pipe(
      Effect.catchTag("NotFoundError", () => Effect.succeed(null)),
      Effect.catchTag("StorageError", () => Effect.succeed(null)),
    ),
  );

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

  // Parse dates for display
  const createdAt = new Date(result.createdAt);
  const expiresAt = new Date(result.expiresAt);

  return (
    <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
      {/* Report Header */}
      <div className="mb-8 pb-4 border-b border-gray-200 dark:border-gray-700">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
          Analysis Report
        </h1>
        <div className="text-sm text-gray-500 dark:text-gray-400 space-y-1">
          <p>
            Generated:{" "}
            {createdAt.toLocaleDateString(locale, {
              year: "numeric",
              month: "long",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          <p className="text-amber-600 dark:text-amber-400">
            This report expires:{" "}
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

      {/* Form-specific Report Component */}
      <ReportComponent
        report={result.report}
        sources={result.sources}
        locale={locale}
      />
    </main>
  );
}
