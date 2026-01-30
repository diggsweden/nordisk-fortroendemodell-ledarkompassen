/**
 * Utility for creating translators with merged form and global messages.
 */

import { createTranslator } from "next-intl";

import type { Form, Messages } from "@/forms/types";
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
 * @param locale - The locale code (e.g., 'en', 'sv')
 * @param form - The form definition
 * @returns A translator function compatible with next-intl/use-intl
 *
 * @example
 * ```typescript
 * const t = await createFormTranslator('en', registrationForm);
 *
 * // Access form-specific translations
 * t('registration.firstName.label');  // "First Name"
 *
 * // Access global translations
 * t('common.submit');  // "Submit"
 * t('forms.validation.required');  // "This field is required"
 * ```
 */
export async function createFormTranslator(locale: string, form: Form) {
  const [baseMessages, formMessages] = await Promise.all([
    getBaseMessages(locale),
    getMessages(form, locale),
  ]);

  // Merge messages - form messages override base messages
  const messages = {
    ...baseMessages,
    ...formMessages,
  };

  return createTranslator({
    locale,
    messages,
  });
}

/**
 * Get merged messages for a form without creating a translator.
 *
 * Useful when you need to pass messages to NextIntlClientProvider
 * or other contexts that expect raw message objects.
 *
 * @param locale - The locale code (e.g., 'en', 'sv')
 * @param form - The form definition
 * @returns Merged messages object
 *
 * @example
 * ```typescript
 * const messages = await getMergedFormMessages('en', registrationForm);
 *
 * return (
 *   <NextIntlClientProvider messages={messages} locale={locale}>
 *     <FormRenderer form={form} />
 *   </NextIntlClientProvider>
 * );
 * ```
 */
export async function getMergedFormMessages(
  locale: string,
  form: Form,
): Promise<Messages> {
  const [baseMessages, formMessages] = await Promise.all([
    getBaseMessages(locale),
    getMessages(form, locale),
  ]);

  return {
    ...baseMessages,
    ...formMessages,
  };
}
