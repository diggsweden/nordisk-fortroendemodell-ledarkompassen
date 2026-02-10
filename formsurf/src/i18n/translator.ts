/**
 * Utility for creating translators with merged form and global messages.
 *
 * Functions in this module use "use cache" directive for optimal caching.
 */

import merge from "deepmerge";
import { cacheLife } from "next/cache";
import { createTranslator } from "next-intl";

import { getFormById } from "@/forms";
import type { Messages } from "@/forms/types";
import { getMessages } from "@/forms/types";

/**
 * Load base/global messages for a locale.
 */
async function getBaseMessages(locale: string): Promise<Messages> {
  const messagesModule = (await import(`../messages/${locale}.json`)) as {
    default: Messages;
  };
  return messagesModule.default;
}

/**
 * Create a translator with both global and form-specific messages merged.
 *
 * Form messages take precedence over global messages when keys conflict,
 * allowing forms to override common translations if needed.
 *
 * This function is cached with "use cache" - results are cached by (locale, formId).
 *
 * @param locale - The locale code (e.g., 'en', 'sv')
 * @param formId - The form identifier
 * @returns A translator function compatible with next-intl/use-intl
 * @throws Error if form not found or doesn't support the locale
 *
 * @example
 * ```typescript
 * const t = await createFormTranslator('en', 'user-registration');
 *
 * // Access form-specific translations
 * t('registration.firstName.label');  // "First Name"
 *
 * // Access global translations
 * t('common.submit');  // "Submit"
 * t('forms.validation.required');  // "This field is required"
 * ```
 */
export async function createFormTranslator(locale: string, formId: string) {
  return createTranslator({
    locale,
    messages: await getMergedFormMessages(locale, formId),
  });
}

/**
 * Get merged messages for a form without creating a translator.
 *
 * Useful when you need to pass messages to NextIntlClientProvider
 * or other contexts that expect raw message objects.
 *
 * This function is cached with "use cache" - results are cached by (locale, formId).
 *
 * @param locale - The locale code (e.g., 'en', 'sv')
 * @param formId - The form identifier
 * @returns Merged messages object
 * @throws Error if form not found or doesn't support the locale
 *
 * @example
 * ```typescript
 * const messages = await getMergedFormMessages('en', 'user-registration');
 *
 * return (
 *   <NextIntlClientProvider messages={messages} locale={locale}>
 *     <FormRenderer formId={formId} />
 *   </NextIntlClientProvider>
 * );
 * ```
 */
export async function getMergedFormMessages(
  locale: string,
  formId: string,
): Promise<Messages> {
  "use cache";
  cacheLife("max");

  const form = getFormById(formId, locale);
  if (!form) {
    throw new Error(
      `Form "${formId}" not found or does not support locale "${locale}"`,
    );
  }

  const [baseMessages, formMessages] = await Promise.all([
    getBaseMessages(locale),
    getMessages(form, locale),
  ]);

  return merge(baseMessages, formMessages) as Messages;
}
