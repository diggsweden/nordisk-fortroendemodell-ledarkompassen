/**
 * Form page - Server Component.
 *
 * Loads form by ID, resolves translations server-side,
 * and renders the form with AI chat assistant.
 *
 * Fully prerendered - all params known via generateStaticParams.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChatDrawerMount } from "@/components/chat/chat-drawer-mount";
import { FormContent } from "@/components/form/form-content";
import { FormContextProviders } from "@/components/form/form-context-providers";
import { getFormById, getFormLocales, getForms } from "@/forms";
import type { Form } from "@/forms/types";
import { WizardProvider } from "@/hooks/use-wizard";
import type { SupportedLocale } from "@/i18n/routing";
import { createFormTranslator, getMergedFormMessages } from "@/i18n/translator";
import { prepareFieldConfigs, prepareWizardPages } from "@/lib/form-utils";
import { submitAndAnalyze } from "../actions";
import RouteRoot from "../root";

type Props = {
  params: Promise<{ locale: string; formId: string }>;
};

/**
 * Generate static params for all form + locale combinations.
 * Enables static generation of form pages at build time.
 */
export async function generateStaticParams() {
  return getForms().flatMap((form) =>
    getFormLocales(form).map((locale) => ({ formId: form.id, locale })),
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, formId } = await params;
  const form = getFormById(formId, locale);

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

function getFormSuggestions(form: Form, locale: string) {
  if (form.suggestions && locale in form.suggestions) {
    const suggestions = form.suggestions[locale as SupportedLocale];
    if (suggestions?.length) {
      return suggestions;
    }
  }
  return undefined;
}

export default async function FormPage({ params }: Props) {
  const { locale, formId } = await params;
  const form = getFormById(formId, locale);

  if (!form) {
    // 404 if form doesn't exist or doesn't support this locale
    notFound();
  }

  // Resolve all translations server-side
  const t = await createFormTranslator(locale, form.id);
  const fieldConfigs = await prepareFieldConfigs(form.id, locale);
  const wizardPages = await prepareWizardPages(form.id, locale);
  const formTitle = t(form.nameKey);
  const formDescription = form.descriptionKey
    ? t(form.descriptionKey)
    : undefined;
  const submitLabel = t("common.submit");

  const chatTitle = t("chat.title");
  const chatCloseLabel = t("chat.closeLabel");
  const chatDescription = t("chat.description");

  // Client components on this page (wizard chrome, chat heading, validation
  // error map) must see the form's message overrides, not just the globals
  // the root layout provides — e.g. HCG restores "Princip" over the neutral
  // "Steg" wizard vocabulary. The nested provider scopes the merged catalog
  // to the form subtree.
  const mergedMessages = await getMergedFormMessages(locale, form.id);

  return (
    <RouteRoot className="px-4 py-12 lg:px-8 bg-form-background grow">
      <NextIntlClientProvider locale={locale} messages={mergedMessages}>
        <FormContextProviders
          submitAction={submitAndAnalyze.bind(null, form.id, locale)}
          formId={form.id}
        >
          <WizardProvider pages={wizardPages}>
            {/* Form section - scrollable */}
            <div className="mx-auto max-w-4xl">
              {/* Header */}
              <header className="mb-8">
                <h1 className="text-wrap text-xl md:text-2xl mb-lg md:mb-xl text-brown-800">
                  {formTitle}
                </h1>
                {formDescription && (
                  <p className="mt-2 text-lg text-brown-700">
                    {formDescription}
                  </p>
                )}
              </header>
              <FormContent
                fieldConfigs={fieldConfigs}
                submitLabel={submitLabel}
                pages={wizardPages ?? undefined}
              />
              {/* Chat drawer with floating button - client-only, lazy-loaded */}
              <ChatDrawerMount
                formId={form.id}
                locale={locale}
                suggestions={getFormSuggestions(form, locale)}
                title={chatTitle}
                closeLabel={chatCloseLabel}
                description={chatDescription}
              />
            </div>
          </WizardProvider>
        </FormContextProviders>
      </NextIntlClientProvider>
    </RouteRoot>
  );
}
