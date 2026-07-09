import { createNavigation } from "next-intl/navigation";
import { defineRouting } from "next-intl/routing";

/**
 * Site-wide supported locales.
 */
export const locales = ["en", "no", "sv", "fi", "da", "is"] as const;

/** Maps ISO locale codes to full language names */
const LOCALE_TO_LANGUAGE: Record<string, string> = {
  en: "English",
  no: "Norwegian",
  sv: "Swedish",
  fi: "Finnish",
  da: "Danish",
  is: "Icelandic",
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
    },
    "/form/[formSlug]": {
      en: "/form/[formSlug]",
      no: "/skjema/[formSlug]",
      sv: "/formular/[formSlug]",
      fi: "/lomake/[formSlug]",
      da: "/formular/[formSlug]",
      is: "/eydhublad/[formSlug]",
    },
    "/form/[formSlug]/form": {
      en: "/form/[formSlug]/form",
      no: "/skjema/[formSlug]/form",
      sv: "/formular/[formSlug]/form",
      fi: "/lomake/[formSlug]/form",
      da: "/formular/[formSlug]/form",
      is: "/eydhublad/[formSlug]/form",
    },
    "/assistant": {
      en: "/assistant",
      no: "/assistent",
    },
    "/results/[uuid]": {
      en: "/results/[uuid]",
      no: "/resultater/[uuid]",
      sv: "/resultat/[uuid]",
      fi: "/tulokset/[uuid]",
      da: "/resultater/[uuid]",
      is: "/nidurstodur/[uuid]",
    },
    "/login": "/login",
  },
});

// Lightweight wrappers around Next.js' navigation APIs
// that will consider the routing configuration
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
