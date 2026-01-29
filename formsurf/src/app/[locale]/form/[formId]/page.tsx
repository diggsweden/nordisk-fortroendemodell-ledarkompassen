/**
 * Dynamic form page - Server Component.
 *
 * Loads form by ID, resolves translations server-side,
 * and renders the form with AI chat assistant.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FormContextProviders } from "@/components/form/form-context-providers";
import { FormContent } from "@/components/form/form-content";
import ChatWidget from "@/components/chat/chat-widget";
import { getFormById, getForms, getFormLocales } from "@/forms";
import { createFormTranslator } from "@/i18n/translator";
import { prepareFieldConfigs } from "@/lib/form-utils";

import { submitForm } from "./actions";
import type { Form } from "@/forms/types";
import type { SupportedLocale } from "@/i18n/routing";

type Props = {
    params: Promise<{ locale: string; formId: string }>;
};

/**
 * Generate static params for all form + locale combinations.
 * Enables static generation of form pages at build time.
 */
export function generateStaticParams() {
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

    const t = await createFormTranslator(locale, form);
    const title = t(form.nameKey);

    return {
        title: `${title} | FormSurf`,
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

    return (
        <FormContextProviders
            formId={form.id}
            locale={locale}
            submitAction={submitForm.bind(null, form.id)}
            suggestions={getFormSuggestions(form, locale)}
        >
            <div className="flex flex-col lg:flex-row h-screen bg-zinc-50 dark:bg-black">
                {/* Form section - scrollable */}
                <main className="flex-1 overflow-y-auto px-4 py-12 lg:px-8">
                    <div className="mx-auto max-w-xl">
                        {/* Header */}
                        <header className="mb-8">
                            <h1 className="text-3xl font-semibold tracking-tight text-black dark:text-zinc-50">
                                {formTitle}
                            </h1>
                            {formDescription && (
                                <p className="mt-2 text-lg text-zinc-600 dark:text-zinc-400">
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

                <aside className="w-full border-t lg:border-t-0 lg:w-[400px] shrink-0 lg:border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950 lg:-order-1">
                    <div className="flex h-full flex-col">
                        <header className="shrink-0 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
                            <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                                {t("chat.title")}
                            </h2>
                        </header>
                        <div className="flex-1 overflow-hidden">
                            <ChatWidget formId={form.id} />
                        </div>
                    </div>
                </aside>
            </div>
        </FormContextProviders>
    );
}
