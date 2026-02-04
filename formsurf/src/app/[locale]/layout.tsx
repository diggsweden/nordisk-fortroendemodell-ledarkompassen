"use cache";

import type { Metadata } from "next";
import { Ubuntu } from "next/font/google";
import Script from "next/script";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import "../globals.css";
import Image from "next/image";
import Link from "next/link";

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

  // Providing all messages to the client side is the easiest way to get started
  const messages = await getMessages();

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
        <header className="flex w-full flex-row justify-between items-center gap-md border-b-8 border-b-brown-600 bg-white px-md py-5 md:px-10">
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

          {locale === "en" && (
            <a
              href="/sv"
              className="text-sm text-brown-600 flex items-center gap-2"
            >
              <Image
                src="/globe.svg"
                className="text-brown-600"
                alt="language selector"
                width={24}
                height={24}
              />
              Svenska
            </a>
          )}
          {locale === "sv" && (
            <a
              href="/en"
              className="text-sm text-brown-600 flex items-center gap-2"
            >
              <Image
                src="/globe.svg"
                className="text-brown-600"
                alt="language selector"
                width={24}
                height={24}
              />
              English
            </a>
          )}
        </header>
        <NextIntlClientProvider messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
