"use cache";

/**
 * Dynamic form page - Server Component.
 *
 * Loads form by ID, resolves translations server-side,
 * and renders the form with AI chat assistant.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { ChatDrawer, ChatDrawerProvider } from "@/components/chat/chat-drawer";
import { ChatDrawerSkeleton } from "@/components/chat/chat-drawer-skeleton";
import { ChatProvider } from "@/components/chat/chat-provider";
import { FormContent } from "@/components/form/form-content";
import { FormContextProviders } from "@/components/form/form-context-providers";
import { FormLayout } from "@/components/form/form-layout";
import { getFormById, getFormLocales, getForms } from "@/forms";
import type { Form } from "@/forms/types";
import type { SupportedLocale } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";
import { prepareFieldConfigs } from "@/lib/form-utils";
import { submitForm } from "./actions";

type Props = {
  params: Promise<{ locale: string; formId: string }>;
};

/**
 * Generate static params for all form + locale combinations.
 * Enables static generation of form pages at build time.
 */
export async function generateStaticParams() {
  return getForms().flatMap((form) =>
    getFormLocales(form).map((locale) => ({
      formId: form.id,
      locale,
    })),
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, formId } = await params;
  const form = getFormById(formId, locale);

  if (!form) {
    return { title: "Form Not Found" };
  }

  setRequestLocale(locale);
  const t = await createFormTranslator(locale, form);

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
  const t = await createFormTranslator(locale, form);
  const fieldConfigs = prepareFieldConfigs(form.schema, t);
  const formTitle = t(form.nameKey);
  const formDescription = form.descriptionKey
    ? t(form.descriptionKey)
    : undefined;
  const submitLabel = t("common.submit");

  const chatTitle = t("chat.title");
  const chatCloseLabel = t("chat.closeLabel");
  const chatDescription = t("chat.description");

  return (
    // biome-ignore lint/complexity/noUselessFragments: top-level must be some element React can key.
    <>
      <FormContextProviders
        submitAction={submitForm.bind(null, form.id)}
        formId={form.id}
      >
        <ChatDrawerProvider>
          <FormLayout>
            {/* Form section - scrollable */}
            <main className="px-4 py-12 lg:px-8 bg-form-background">
              <div className="mx-auto max-w-4xl">
                {/* Header */}
                <header className="mb-8">
                  <h1 className="text-wrap text-xl md:text-2xl mb-lg md:mb-xl text-brown-800">
                    {formTitle}
                  </h1>
                  {formDescription && (
                    <p className="mt-2 text-lg text-brown-700 dark:text-zinc-400">
                      {formDescription}
                    </p>
                  )}
                </header>

                <FormContent
                  fieldConfigs={fieldConfigs}
                  submitLabel={submitLabel}
                />
              </div>
            </main>
          </FormLayout>

          {/* Chat drawer with floating button */}
          <Suspense fallback={<ChatDrawerSkeleton title={chatTitle} />}>
            <ChatProvider
              formId={formId}
              locale={locale}
              suggestions={getFormSuggestions(form, locale)}
            >
              <ChatDrawer
                title={chatTitle}
                closeLabel={chatCloseLabel}
                description={chatDescription}
              />
            </ChatProvider>
          </Suspense>
        </ChatDrawerProvider>
      </FormContextProviders>
    </>
  );
}
