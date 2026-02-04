"use cache";

import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("aboutPage");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
  };
}

export default async function AboutPage({ params }: Props) {
  cacheLife("max");
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("aboutPage");

  return (
    <main className="px-4 py-12 lg:px-8 bg-form-background grow">
      <div className="mx-auto max-w-3xl">
        <header className="mb-10">
          <h1 className="text-2xl md:text-3xl font-semibold text-brown-800">
            {t("title")}
          </h1>
          <p className="mt-4 text-brown-700 dark:text-zinc-300">{t("intro")}</p>
        </header>

        <div className="space-y-10">
          <section className="space-y-3">
            <h2 className="text-xl font-semibold text-brown-800">
              {t("sections.privacy.title")}
            </h2>
            <p className="text-brown-700 dark:text-zinc-300">
              {t("sections.privacy.body")}
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-brown-800">
              {t("sections.terms.title")}
            </h2>
            <p className="text-brown-700 dark:text-zinc-300">
              {t("sections.terms.body")}
            </p>
            <ul className="list-disc pl-5 text-brown-700 dark:text-zinc-300 space-y-2">
              <li>{t("sections.terms.items.acceptableUse")}</li>
              <li>{t("sections.terms.items.noSensitiveData")}</li>
              <li>{t("sections.terms.items.aiLimitations")}</li>
              <li>{t("sections.terms.items.betaAsIs")}</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-brown-800">
              {t("sections.dataWeProcess.title")}
            </h2>
            <ul className="list-disc pl-5 text-brown-700 dark:text-zinc-300 space-y-2">
              <li>{t("sections.dataWeProcess.items.formAnswers")}</li>
              <li>{t("sections.dataWeProcess.items.chatMessages")}</li>
              <li>{t("sections.dataWeProcess.items.uploads")}</li>
              <li>{t("sections.dataWeProcess.items.analytics")}</li>
              <li>{t("sections.dataWeProcess.items.feedback")}</li>
              <li>{t("sections.dataWeProcess.items.technicalData")}</li>
              <li>{t("sections.dataWeProcess.items.telemetry")}</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-brown-800">
              {t("sections.thirdParties.title")}
            </h2>
            <p className="text-brown-700 dark:text-zinc-300">
              {t("sections.thirdParties.body")}
            </p>
            <ul className="list-disc pl-5 text-brown-700 dark:text-zinc-300 space-y-2">
              <li>{t("sections.thirdParties.items.aiProvider")}</li>
              <li>{t("sections.thirdParties.items.embeddings")}</li>
              <li>{t("sections.thirdParties.items.chroma")}</li>
              <li>{t("sections.thirdParties.items.livekit")}</li>
              <li>{t("sections.thirdParties.items.rateLimitStore")}</li>
              <li>{t("sections.thirdParties.items.matomo")}</li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-brown-800">
              {t("sections.cookies.title")}
            </h2>
            <p className="text-brown-700 dark:text-zinc-300">
              {t("sections.cookies.body")}
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-brown-800">
              {t("sections.retention.title")}
            </h2>
            <p className="text-brown-700 dark:text-zinc-300">
              {t("sections.retention.body")}
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-brown-800">
              {t("sections.contact.title")}
            </h2>
            <p className="text-brown-700 dark:text-zinc-300">
              {t.rich("sections.contact.body", {
                emailAddress: t("contactEmail"),
                email: (chunks) => (
                  <Link
                    className="underline"
                    href={`mailto:${t("contactEmail")}`}
                  >
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
