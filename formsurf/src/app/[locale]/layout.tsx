import type { Metadata } from "next";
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
import NextLink from "next/link";
import { Suspense } from "react";
import { ChatModeProvider } from "@/components/chat/chat-mode";
import { ChatShell } from "@/components/chat/chat-shell";
import { LanguageSelector } from "@/components/navigation/language-selector";
import { getFormById } from "@/forms";
import type { Form } from "@/forms/types";
import type { SupportedLocale } from "@/i18n/routing";
import Logo from "./logo";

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

function getSuggestions(
  form: Form,
  locale: string,
  key: "suggestions" | "standaloneSuggestions",
) {
  const map = form[key];
  if (map && locale in map) {
    const suggestions = map[locale as SupportedLocale];
    if (suggestions?.length) return suggestions;
  }
  return undefined;
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);

  const messages = await getMessages({ locale });

  // Resolve chat config from the HCG form
  const form = getFormById("hcg-self-assessment", locale);
  const formSuggestions = form
    ? getSuggestions(form, locale, "suggestions")
    : undefined;
  const standaloneSuggestions = form
    ? getSuggestions(form, locale, "standaloneSuggestions")
    : undefined;

  return (
    <html lang={locale}>
      <body
        className={`${ubuntu.variable} antialiased bg-background min-h-screen flex flex-col`}
      >
        <NextIntlClientProvider messages={messages}>
          <ChatModeProvider>
            <header className="flex w-full flex-row justify-between items-center gap-md border-b-4 border-b-primary bg-white px-4 py-5 md:px-10">
              <NextLink
                href="/"
                aria-label="HCG Question Compass — home"
                className="forced-colors-visible"
              >
                <Logo width={280} height={40} />
              </NextLink>

              <Suspense fallback={null}>
                <LanguageSelector locale={locale} />
              </Suspense>
            </header>
            {children}
            {form && (
              <Suspense fallback={null}>
                <ChatShell
                  formId={form.id}
                  locale={locale}
                  formSuggestions={formSuggestions}
                  standaloneSuggestions={standaloneSuggestions}
                />
              </Suspense>
            )}
          </ChatModeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
