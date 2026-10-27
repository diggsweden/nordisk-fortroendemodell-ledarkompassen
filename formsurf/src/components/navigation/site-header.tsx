/**
 * App bar: logo link and language selector.
 *
 * Rendered by the `(site)` layout and, per form, by `form/[formId]/layout`,
 * since only the form layout knows where its logo should point and which
 * locales the form ships.
 */

import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { LanguageSelector } from "@/components/navigation/language-selector";

export function SiteHeader({
  locale,
  supportedLocales,
  logo,
}: {
  locale: string;
  supportedLocales: readonly string[];
  logo: { href: string; ariaLabel: string; newTab: boolean };
}) {
  return (
    <header className="flex w-full flex-row justify-between items-center gap-md border-b-8 border-b-brown-600 bg-white px-4 py-5 md:px-10">
      <a
        aria-label={logo.ariaLabel}
        className="forced-colors-visible"
        href={logo.href}
        {...(logo.newTab && { target: "_blank", rel: "noopener noreferrer" })}
      >
        <Logo width={248} height={44} />
      </a>

      <Suspense fallback={null}>
        <LanguageSelector locale={locale} supportedLocales={supportedLocales} />
      </Suspense>
    </header>
  );
}
