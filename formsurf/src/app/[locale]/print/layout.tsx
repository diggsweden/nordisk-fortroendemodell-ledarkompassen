import type { Metadata } from "next";
import "./print.css";

/**
 * Pages the report PDFs are printed from. Only the locale root layout wraps
 * them, so there is no site header, navigation or footer to hide: the PDF
 * route fetches the page, inlines its CSS and fonts, drops its scripts and
 * hands the HTML to Gotenberg. See `lib/effect/services/PdfPrintService.ts`.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function PrintLayout({
  children,
}: LayoutProps<"/[locale]/print">) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-6 print:p-0">
      {children}
    </main>
  );
}
