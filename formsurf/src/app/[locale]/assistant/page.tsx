"use cache";

import { ArrowLeftIcon, ConstructionIcon } from "lucide-react";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { getFormSlug } from "@/forms/slugs";
import { Link, routing } from "@/i18n/routing";

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("assistantPage");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
  };
}

export default async function AssistantPage({ params }: Props) {
  cacheLife("max");
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("assistantPage");
  const formSlug =
    getFormSlug("hcg-self-assessment", locale) ?? "human-centric-governance";

  return (
    <main className="px-4 py-12 lg:px-8 bg-digg-background grow">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-digg-text/80 hover:text-digg-text mb-6"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          {t("backToHome")}
        </Link>

        <div className="bg-digg-white border border-digg-black-10 rounded-lg p-8 lg:p-10">
          <div className="flex items-center gap-3 mb-4 text-digg-green">
            <ConstructionIcon className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-medium uppercase tracking-wide">
              {t("comingSoonTag")}
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold font-heading text-digg-text mb-3">
            {t("title")}
          </h1>
          <p className="text-digg-text/90 leading-relaxed mb-6">{t("body")}</p>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button size="lg" variant="default" asChild>
              <Link
                href={{ pathname: "/form/[formSlug]", params: { formSlug } }}
              >
                {t("startAssessmentCta")}
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/">{t("backToHomeCta")}</Link>
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
