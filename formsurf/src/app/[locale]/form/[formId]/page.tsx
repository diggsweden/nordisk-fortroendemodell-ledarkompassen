/**
 * Dynamic form page - Server Component.
 * 
 * Loads form by ID, resolves translations server-side,
 * and passes pre-translated field configs to the client form.
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { FormRenderer } from '@/components/form/form-renderer';
import { getFormById, getForms } from '@/forms';
import { createFormTranslator } from '@/i18n/translator';
import { prepareFieldConfigs } from '@/lib/form-utils';

import { submitForm } from './actions';

type Props = {
  params: Promise<{ locale: string; formId: string }>;
};

/**
 * Generate static params for all form + locale combinations.
 * Enables static generation of form pages at build time.
 */
export function generateStaticParams() {
  return getForms().flatMap(form =>
    Object.keys(form.messages).map(locale => ({
      formId: form.id,
      locale,
    }))
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, formId } = await params;
  const form = getFormById(formId, locale);

  if (!form) {
    return { title: 'Form Not Found' };
  }

  const t = await createFormTranslator(locale, form);
  const title = t(form.nameKey);

  return {
    title: `${title} | FormSurf`,
    description: form.descriptionKey ? t(form.descriptionKey) : undefined,
  };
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
  const formDescription = form.descriptionKey ? t(form.descriptionKey) : undefined;
  const submitLabel = t('common.submit');

  return (
    <div className="flex min-h-screen items-start justify-center bg-zinc-50 py-12 px-4 dark:bg-black">
      <main className="w-full max-w-xl">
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

        <FormRenderer
          formId={form.id}
          fieldConfigs={fieldConfigs}
          submitLabel={submitLabel}
          submitAction={submitForm}
        />
      </main>
    </div>
  );
}
