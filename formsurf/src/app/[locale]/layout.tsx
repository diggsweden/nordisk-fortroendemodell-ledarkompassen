import type { Metadata, Viewport } from "next";
import { Ubuntu } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import "../globals.css";
import { MatomoTagManager } from "@/components/analytics/matomo-tag-manager";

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

/**
 * `resizes-content` shrinks the layout viewport — and with it every `dvh` unit —
 * when the software keyboard opens. The chat sheet is `fixed bottom-0`, so under
 * the default `resizes-visual` the keyboard would slide up over the composer and
 * hide what the user is typing.
 *
 * Deliberately no `maximumScale`/`userScalable`: pinch-zoom stays available.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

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
    verification: {
      google: "KED3GEssKovqDcA58fXvLkfwUAx0aza4EhkcraNS2TQ",
    },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  // Validate that the incoming `locale` is valid
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Message JSON resolves from the module graph - build-time work, no cache needed
  const messages = await getMessages({ locale });

  return (
    <html lang={locale}>
      <head>
        {process.env.NODE_ENV === "production" && <MatomoTagManager />}
      </head>
      <body
        className={`${ubuntu.variable} antialiased bg-background min-h-screen flex flex-col`}
      >
        <NextIntlClientProvider messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
