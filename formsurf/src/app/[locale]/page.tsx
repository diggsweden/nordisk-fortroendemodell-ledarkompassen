"use cache";

import { cacheLife } from "next/cache";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { HeroSection } from "@/components/home/hero-section";
import { Link as IntlLink, routing } from "@/i18n/routing";

export async function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function HomePage({ params }: Props) {
  cacheLife("max");
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");

  return (
    <main className="flex min-h-[calc(100svh-var(--nav-height))] flex-col bg-digg-background">
      <HeroSection />
      <footer className="px-10 py-8 mt-auto border-t border-digg-black-10 text-sm text-muted-foreground">
        <p>
          {t("developedBy")}{" "}
          <Link
            className="text-muted-foreground underline"
            href="https://www.digg.se"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("diggName")}
          </Link>
          ,{" "}
          <Link
            className="text-muted-foreground underline"
            href="https://www.digdir.no"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("digdirName")}
          </Link>{" "}
          {t("conjunctionAnd")}{" "}
          <Link
            className="text-muted-foreground underline"
            href="https://www.dvv.fi"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("dvvName")}
          </Link>
        </p>
        <p className="mt-2">{t("fundedBy")}</p>
        <p className="mt-2">{t("hcgDevelopedBy")}</p>
        <IntlLink href="/about" className="underline mt-2 inline-block">
          {t("about")}
        </IntlLink>
      </footer>
    </main>
  );
}
