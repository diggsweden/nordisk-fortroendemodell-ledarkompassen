import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { Ubuntu } from "next/font/google";
import { notFound } from "next/navigation";
import Script from "next/script";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import "../globals.css";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { LanguageSelector } from "@/components/navigation/language-selector";

/**
 * Cached messages fetch for next-intl.
 * Messages rarely change, so we cache aggressively.
 * The locale becomes part of the cache key automatically.
 */
async function getCachedMessages(locale: string) {
  "use cache";
  cacheLife("max");
  return getMessages({ locale });
}

const ubuntu = Ubuntu({
  variable: "--font-ubuntu",
  subsets: ["latin"],
  weight: ["300", "400", "500", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "AI-Assisted Forms",
    absolute: "FormSurf - AI-Assisted Forms",
    template: "%s | FormSurf",
  },
  description: "Build intelligent forms with real-time AI guidance",
};

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  const matomoContainerUrl = process.env.NEXT_PUBLIC_MATOMO_CONTAINER_URL;

  // Validate that the incoming `locale` is valid
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Enable static rendering
  setRequestLocale(locale);

  // Fetch cached messages - translations rarely change
  const messages = await getCachedMessages(locale);

  return (
    <html lang={locale}>
      <head>
        {matomoContainerUrl ? (
          <Script id="matomo-tag-manager" strategy="afterInteractive">
            {`
              var _mtm = window._mtm = window._mtm || [];
              _mtm.push({'mtm.startTime': (new Date().getTime()), 'event': 'mtm.Start'});
              (function() {
                var d=document, g=d.createElement('script'), s=d.getElementsByTagName('script')[0];
                g.async=true; g.src='https://webbanalys.digg.se/js/container_9DnF8wKu.js'; s.parentNode.insertBefore(g,s);
              })();
            `}
          </Script>
        ) : null}
      </head>
      <body
        className={`${ubuntu.variable} antialiased bg-background dark:bg-black min-h-screen flex flex-col`}
      >
        <NextIntlClientProvider messages={messages}>
          <header className="flex w-full flex-row justify-between items-center gap-md border-b-8 border-b-brown-600 bg-white px-4 py-5 md:px-10">
            <Link
              aria-label="Dataportal logga länk till startsida"
              className="forced-colors-visible"
              href="https://www.dataportal.se/"
            >
              <Image
                src="/dataportal.svg"
                alt="Dataportal logo"
                width={248}
                height={100}
              />
            </Link>

            <Suspense fallback={null}>
              <LanguageSelector />
            </Suspense>
          </header>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
