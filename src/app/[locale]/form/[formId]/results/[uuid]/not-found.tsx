import Link from "next/link";
import { FeedbackModal } from "@/components/feedback/feedback-modal";

/**
 * Not Found page for expired or invalid analysis results.
 *
 * Shown when:
 * - The UUID doesn't exist in storage
 * - The result has expired (TTL exceeded)
 * - The form no longer exists
 *
 * TODO: We don't get any params here, so we can't set the locale for static rendering.
 *       Gotta sort this out somehow.
 */
export default function ResultsNotFound() {
  return (
    <main className="flex-1 container mx-auto px-4 py-16 max-w-2xl text-center">
      <div className="bg-digg-orange-10 border border-digg-orange-25 rounded-lg p-8">
        <h1 className="text-2xl font-bold text-digg-brown-100 mb-4">
          Results Not Available
        </h1>
        <p className="text-digg-brown-100 mb-6">
          This analysis report has expired or does not exist. Analysis results
          are only available for a limited time after generation.
        </p>
        <p className="text-sm text-digg-warning-text mb-8">
          If you need a new analysis, please submit the form again.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center px-6 py-3 bg-digg-brown-100 text-digg-white rounded-lg hover:bg-digg-black-hover transition-colors"
        >
          Return to Home
        </Link>
      </div>
      <FeedbackModal />
    </main>
  );
}
