"use cache";

/**
 * Form info page - Server Component.
 *
 * Landing page for a single form: name, description, background dialogs,
 * and a CTA to the actual form at ./form. The client's CMS links here.
 */

import { ArrowRightIcon } from "lucide-react";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FormInfoActions } from "@/components/form/form-info-actions";
import { Button } from "@/components/ui/button";
import { getFormBySlug, getFormLocales, getFormSlug, getForms } from "@/forms";
import { Link as IntlLink } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";

type Props = {
  params: Promise<{ locale: string; formSlug: string }>;
};

/**
 * Generate static params for all form + locale combinations.
 */
export async function generateStaticParams() {
  return getForms().flatMap((form) =>
    getFormLocales(form).flatMap((locale) => {
      const slug = getFormSlug(form.id, locale);
      if (!slug) return [];
      return [{ formSlug: slug, locale }];
    }),
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, formSlug } = await params;
  const form = getFormBySlug(formSlug, locale);

  if (!form) {
    setRequestLocale(locale);
    const tNotFound = await getTranslations({
      locale,
      namespace: "forms.notFound",
    });
    return { title: tNotFound("title") };
  }

  setRequestLocale(locale);
  const t = await createFormTranslator(locale, form.id);

  return {
    title: t(form.nameKey),
    description: form.descriptionKey ? t(form.descriptionKey) : undefined,
  };
}

/** Maps form IDs to their `home.forms.*` message key. */
const FORM_MESSAGE_KEYS: Record<string, string> = {
  "ai-risk-assessment": "aiRiskAssessment",
  "hcg-self-assessment": "hcgSelfAssessment",
};

export default async function FormInfoPage({ params }: Props) {
  cacheLife("max"); // Never revalidate - static content
  const { locale, formSlug } = await params;
  const form = getFormBySlug(formSlug, locale);

  if (!form) {
    notFound();
  }

  setRequestLocale(locale);
  const t = await createFormTranslator(locale, form.id);
  const tHome = await getTranslations({ locale, namespace: "home" });

  const formTitle = t(form.nameKey);
  const formDescription = form.descriptionKey
    ? t(form.descriptionKey)
    : undefined;
  const messageKey = FORM_MESSAGE_KEYS[form.id];
  const ctaLabel = messageKey
    ? tHome(`forms.${messageKey}.cta`)
    : t("common.submit");

  return (
    <main className="px-4 py-12 lg:px-8 bg-digg-background grow">
      <div className="mx-auto max-w-4xl flex flex-col gap-8">
        <header>
          <h1 className="text-wrap text-xl md:text-2xl mb-lg md:mb-xl text-brown-800">
            {formTitle}
          </h1>
          {formDescription && (
            <p className="mt-2 text-lg text-brown-700">{formDescription}</p>
          )}
        </header>

        <FormInfoActions showTrustModel={form.id === "ai-risk-assessment"} />

        <div>
          <Button className="text-md" size="lg" variant="default" asChild>
            <IntlLink
              href={{
                pathname: "/form/[formSlug]/form",
                params: { formSlug },
              }}
              aria-label={ctaLabel}
              className="relative pr-14 group"
            >
              {ctaLabel}
              <ArrowRightIcon className="w-6 h-6 text-white" />
            </IntlLink>
          </Button>
        </div>
      </div>
    </main>
  );
}
