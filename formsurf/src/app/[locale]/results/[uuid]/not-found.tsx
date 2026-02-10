import { FeedbackModal } from "@/components/feedback/feedback-modal";
import { Link } from "@/i18n/routing";

/**
 * Not Found page for expired or invalid analysis results.
 *
 * Shown when:
 * - The UUID doesn't exist in storage
 * - The result has expired (TTL exceeded)
 * - The form no longer exists
 */
export default function ResultsNotFound() {
  return (
    <main className="flex-1 container mx-auto px-4 py-16 max-w-2xl text-center">
      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-8">
        <h1 className="text-2xl font-bold text-amber-800 dark:text-amber-200 mb-4">
          Results Not Available
        </h1>
        <p className="text-amber-700 dark:text-amber-300 mb-6">
          This analysis report has expired or does not exist. Analysis results
          are only available for a limited time after generation.
        </p>
        <p className="text-sm text-amber-600 dark:text-amber-400 mb-8">
          If you need a new analysis, please submit the form again.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center px-6 py-3 bg-brown-600 text-white rounded-lg hover:bg-brown-700 transition-colors"
        >
          Return to Home
        </Link>
      </div>
      <FeedbackModal />
    </main>
  );
}
