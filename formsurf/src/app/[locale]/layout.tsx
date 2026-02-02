"use cache";

import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import "../globals.css";
import Link from "next/link";
import Image from "next/image";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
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
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-zinc-50 dark:bg-black`}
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
