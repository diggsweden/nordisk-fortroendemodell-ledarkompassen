"use client";

/**
 * PDF download button for the results page.
 *
 * Triggers a fetch to the PDF API route and saves the response as a file download.
 * Shows loading state while generating.
 */

import { Download, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  uuid: string;
  locale: string;
};

export function DownloadPdfButton({ uuid, locale }: Props) {
  const t = useTranslations("report");
  const resultsT = useTranslations("results");
  const resultsPageT = useTranslations("resultsPage");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const handleDownload = useCallback(async () => {
    setLoading(true);
    setError(false);

    try {
      const response = await fetch(`/api/results/${uuid}/pdf?locale=${locale}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      // Extract filename from Content-Disposition header or build a fallback
      const disposition = response.headers.get("Content-Disposition");
      let filename = `${resultsT("pdfFilename")}-${new Date().toISOString().split("T")[0]}.pdf`;
      if (disposition) {
        const match = disposition.match(/filename="(.+)"/);
        if (match?.[1]) {
          filename = match[1];
        }
      }

      // Download the blob
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [uuid, locale, resultsT]);

  return (
    <div>
      <Button
        onClick={handleDownload}
        disabled={loading}
        variant="outline"
        size="sm"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("pdf.generating")}
          </>
        ) : (
          <>
            <Download className="h-4 w-4" />
            {t("pdf.download")}
          </>
        )}
      </Button>
      {error && (
        <p className="text-sm text-digg-error-text mt-1">{t("pdf.error")}</p>
      )}
      <p className="text-xs text-digg-warning-text mt-2 max-w-xs">
        {resultsPageT("downloadWarning")}
      </p>
    </div>
  );
}
