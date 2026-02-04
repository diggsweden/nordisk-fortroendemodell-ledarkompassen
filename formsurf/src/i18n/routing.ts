import { createNavigation } from "next-intl/navigation";
import { defineRouting } from "next-intl/routing";

/**
 * Site-wide supported locales.
 */
export const locales = ["en", "sv", "da", "no", "is", "fi"] as const;

/**
 * Union type of all supported locales.
 */
export type SupportedLocale = (typeof locales)[number];

export const routing = defineRouting({
  locales,
  defaultLocale: "en" satisfies SupportedLocale,
  localeCookie: false,
});

// Lightweight wrappers around Next.js' navigation APIs
// that will consider the routing configuration
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
