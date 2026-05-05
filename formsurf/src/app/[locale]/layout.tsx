import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { Ubuntu } from "next/font/google";
import { notFound } from "next/navigation";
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
import { MatomoScript } from "@/components/analytics/matomo-script";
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
  const tCommon = await getTranslations("common");

  return (
    <html lang={locale}>
      <head>{process.env.NODE_ENV === "production" && <MatomoScript />}</head>
      <body
        className={`${ubuntu.variable} antialiased bg-background min-h-screen flex flex-col`}
      >
        <NextIntlClientProvider messages={messages}>
          <header className="flex w-full flex-row justify-between items-center gap-md border-b-8 border-b-brown-600 bg-white px-4 py-5 md:px-10">
            <Link
              aria-label={tCommon("logoAriaLabel")}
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
