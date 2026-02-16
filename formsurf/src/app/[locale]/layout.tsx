import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { Ubuntu } from "next/font/google";
import { notFound } from "next/navigation";
import Script from "next/script";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import { routing } from "@/i18n/routing";
import "../globals.css";
import Link from "next/link";
import { Suspense } from "react";
import { LanguageSelector } from "@/components/navigation/language-selector";
import Logo from "./logo";

/**
 * Cached messages fetch - never revalidates.
 * Locale becomes part of cache key automatically.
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

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const t = await getTranslations("metadata");

  const title = t("title");
  const description = t("description");
  const titleTemplate = t("titleTemplate");

  const languages = Object.fromEntries(
    routing.locales.map((cur) => [
      cur,
      cur === routing.defaultLocale ? "/" : `/${cur}`,
    ]),
  ) as NonNullable<NonNullable<Metadata["alternates"]>["languages"]>;

  return {
    title: {
      default: title,
      absolute: title,
      template: `%s | ${titleTemplate}`,
    },
    description,
    alternates: {
      languages: {
        "x-default": "/",
        ...languages,
      },
    },
    openGraph: {
      title,
      description,
      locale,
      alternateLocale: routing.locales.filter((cur) => cur !== locale),
    },
  };
}

const MATOMO_CONTAINER_URL =
  "https://webbanalys.digg.se/js/container_9DnF8wKu.js";

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  // Validate that the incoming `locale` is valid
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Enable static rendering
  setRequestLocale(locale);

  // Load messages - cached forever, never revalidates
  const messages = await getCachedMessages(locale);

  return (
    <html lang={locale}>
      <head>
        {process.env.NODE_ENV === "production" && (
          <>
            <Script id="matomo-analytics" strategy="afterInteractive">
              {`
                var _paq = window._paq = window._paq || [];
                _paq.push(['trackPageView']);
                _paq.push(['enableLinkTracking']);
                (function() {
                  var u="//webbanalys.digg.se/";
                  _paq.push(['setTrackerUrl', u+'matomo.php']);
                  _paq.push(['setSiteId', '20']);
                  var d=document, g=d.createElement('script'), s=d.getElementsByTagName('script')[0];
                  g.async=true; g.src=u+'matomo.js'; s.parentNode.insertBefore(g,s);
                })();
              `}
            </Script>
            <Script id="matomo-tag-manager" strategy="afterInteractive">
              {`
                var _mtm = window._mtm = window._mtm || [];
                _mtm.push({'mtm.startTime': (new Date().getTime()), 'event': 'mtm.Start'});
                (function() {
                  var d=document, g=d.createElement('script'), s=d.getElementsByTagName('script')[0];
                  g.async=true; g.src='${MATOMO_CONTAINER_URL}'; s.parentNode.insertBefore(g,s);
                })();
              `}
            </Script>
          </>
        )}
      </head>
      <body
        className={`${ubuntu.variable} antialiased bg-background min-h-screen flex flex-col`}
      >
        <NextIntlClientProvider messages={messages}>
          <header className="flex w-full flex-row justify-between items-center gap-md border-b-8 border-b-brown-600 bg-white px-4 py-5 md:px-10">
            <Link
              aria-label="Dataportal logga länk till startsida"
              className="forced-colors-visible"
              href="https://www.dataportal.se/"
            >
              <Logo width={248} height={44} />
            </Link>

            <Suspense fallback={null}>
              <LanguageSelector locale={locale} />
            </Suspense>
          </header>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
