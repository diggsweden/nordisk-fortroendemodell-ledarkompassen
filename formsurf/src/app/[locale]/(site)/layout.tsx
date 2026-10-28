import { getLocale, getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/navigation/site-header";
import { locales } from "@/i18n/routing";
import { getLogoLink } from "@/lib/logo-link";

/**
 * Pages that belong to no form: the logo goes to the dataportal.se home page
 * and every locale is offered.
 */
export default async function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();
  const t = await getTranslations("common");

  return (
    <>
      <SiteHeader
        locale={locale}
        supportedLocales={locales}
        logo={{
          href: getLogoLink(undefined, locale).href,
          ariaLabel: t("logoAriaLabel"),
          newTab: false,
        }}
      />
      {children}
    </>
  );
}
