import { defineRouting } from "next-intl/routing";

/**
 * Site-wide supported locales.
 */
export const locales = ["en", "no", "sv", "fi", "da", "is", "lv"] as const;

/** Maps ISO locale codes to full language names */
const LOCALE_TO_LANGUAGE: Record<string, string> = {
  en: "English",
  no: "Norwegian",
  sv: "Swedish",
  fi: "Finnish",
  da: "Danish",
  is: "Icelandic",
  lv: "Latvian",
};

/** Gets the full language name from a locale code */
export const getLanguageName = (locale: string): string =>
  LOCALE_TO_LANGUAGE[locale] ?? locale;

/**
 * Union type of all supported locales.
 */
export type SupportedLocale = (typeof locales)[number];

export const routing = defineRouting({
  locales,
  defaultLocale: "en" satisfies SupportedLocale,
  localePrefix: "as-needed",
  localeCookie: false,
  localeDetection: false,
  pathnames: {
    "/": "/",
    "/about": {
      en: "/privacy-policy",
      no: "/personvernpolicy",
      sv: "/integritetspolicy",
      fi: "/tietosuojakaytanto",
      da: "/privatlivspolitik",
      is: "/personuverndarstefna",
      lv: "/privatuma-politika",
    },
    // Form routes are keyed by form id and intentionally NOT localized: on the
    // per-form subdomains the path is hidden behind the proxy rewrite (URL bar
    // stays at the root), so a translated path would never be seen by anyone.
    "/form/[formId]": "/form/[formId]",
    "/form/[formId]/form": "/form/[formId]/form",
    "/assistant": {
      en: "/assistant",
      no: "/assistent",
    },
    // Results live under their form internally. On a per-form subdomain the
    // public URL is this bare `/results/[uuid]` shape, which the proxy
    // rewrites into the form; the path-based shape below is for hosts
    // without a form subdomain (development).
    "/form/[formId]/results/[uuid]": {
      en: "/form/[formId]/results/[uuid]",
      no: "/form/[formId]/resultater/[uuid]",
      sv: "/form/[formId]/resultat/[uuid]",
      fi: "/form/[formId]/tulokset/[uuid]",
      da: "/form/[formId]/resultater/[uuid]",
      is: "/form/[formId]/nidurstodur/[uuid]",
      lv: "/form/[formId]/rezultati/[uuid]",
    },
    "/results/[uuid]": {
      en: "/results/[uuid]",
      no: "/resultater/[uuid]",
      sv: "/resultat/[uuid]",
      fi: "/tulokset/[uuid]",
      da: "/resultater/[uuid]",
      is: "/nidurstodur/[uuid]",
      lv: "/rezultati/[uuid]",
    },
    "/login": "/login",
  },
});
