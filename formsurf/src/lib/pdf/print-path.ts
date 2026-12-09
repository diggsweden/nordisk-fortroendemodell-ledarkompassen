import { routing } from "@/i18n/routing";

/**
 * Path of a print page (`app/[locale]/print/…`) for a locale. The default
 * locale has no prefix (`as-needed`); asking for one would cost a redirect.
 */
export function printPagePath(locale: string, page: string): string {
  const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  return `${prefix}/print/${page}`;
}
