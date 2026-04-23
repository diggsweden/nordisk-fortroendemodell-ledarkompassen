"use cache";

import { cacheLife } from "next/cache";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FeatureCards } from "@/components/home/feature-cards";
import { HeroSection } from "@/components/home/hero-section";
import { InfoBoxes } from "@/components/home/info-boxes";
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
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-8 lg:gap-12 px-10 py-10 lg:h-[calc(100svh-var(--nav-height))]">
        <HeroSection />
        <InfoBoxes />
      </section>
      <FeatureCards />
      <footer className="px-10 py-8 mt-auto border-t border-digg-black-10 text-sm text-muted-foreground">
        <p>{t("developedBy")}</p>
        <IntlLink href="/about" className="underline mt-2 inline-block">
          {t("about")}
        </IntlLink>
      </footer>
    </main>
  );
}
