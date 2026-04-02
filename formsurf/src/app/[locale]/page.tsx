"use cache";

import { cacheLife } from "next/cache";
import { setRequestLocale } from "next-intl/server";
import { FeatureCards } from "@/components/home/feature-cards";
import { HeroSection } from "@/components/home/hero-section";
import { routing } from "@/i18n/routing";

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

  return (
    <main
      data-slot="home-layout"
      className="block h-[calc(100svh-var(--nav-height))] flex-col bg-digg-background"
    >
      <HeroSection />
      <FeatureCards />
    </main>
  );
}
