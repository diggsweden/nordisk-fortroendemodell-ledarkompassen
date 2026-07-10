/**
 * Client-safe form slug registry.
 *
 * This module contains ONLY slug ↔ locale mappings so that client components
 * can resolve localized URLs without pulling in the full form registry
 * (schemas, AI configs, report components, etc.).
 */

import type { SupportedLocale } from "@/i18n/routing";

/**
 * Slug registry: formId → locale → slug.
 *
 * When adding a new form, add its slug mapping here and reference it
 * from the form definition via `slugs: formSlugs["your-form-id"]`.
 */
export const formSlugs = {
  "ai-risk-assessment": {
    sv: "sjalvskattning",
    en: "self-assessment",
    da: "selvvurdering",
    no: "selvvurdering",
    is: "sjalfsmat",
    fi: "itsearviointi",
  },
  "hcg-self-assessment": {
    en: "human-centric-governance",
    no: "menneskesentrert-styring",
    sv: "manniskocentrerad-styrning",
    fi: "ihmiskeskeinen-hallinto",
    da: "menneskecentreret-styring",
    is: "mannmidad-stjornun",
  },
} satisfies Record<string, Partial<Record<SupportedLocale, string>>>;

/** Registered form ids, as a type — misspelling one anywhere is a build error. */
export type FormId = keyof typeof formSlugs;

// Widened view for lookups keyed by a runtime string.
const slugsByFormId: Record<
  string,
  Partial<Record<SupportedLocale, string>>
> = formSlugs;

/**
 * Get the localized slug for a form.
 */
export function getFormSlug(
  formId: string,
  locale: string,
): string | undefined {
  return slugsByFormId[formId]?.[locale as SupportedLocale];
}

/**
 * Get the form ID from a localized slug.
 */
export function getFormIdBySlug(
  slug: string,
  locale: string,
): string | undefined {
  for (const [formId, slugs] of Object.entries(formSlugs)) {
    if (slugs[locale as SupportedLocale] === slug) {
      return formId;
    }
  }
  return undefined;
}
