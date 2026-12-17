import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { SiteHeader } from "@/components/navigation/site-header";
import { getFormById, getFormLocales, getForms } from "@/forms";
import { createFormTranslator } from "@/i18n/translator";
import { getLogoLink } from "@/lib/logo-link";

/**
 * Every form + locale combination, so the form id is known at build time for
 * all routes below — including results, whose uuid is not.
 */
export async function generateStaticParams({
  params,
}: {
  params: { locale: string };
}) {
  return getForms()
    .filter((form) => getFormLocales(form).includes(params.locale))
    .map((form) => ({ formId: form.id }));
}

/**
 * Pages under a form are titled by the form, not the site: the site-wide
 * template names one product, and each form is served as its own site.
 * `absolute` keeps the root template off the form's own name; `template`
 * applies to child segments (form, results), not to `page.tsx` here.
 */
export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]/form/[formId]">): Promise<Metadata> {
  const { formId } = await params;
  const locale = await getLocale();
  const form = getFormById(formId, locale);
  if (!form) return {};

  const t = await createFormTranslator(locale, form.id);
  const name = t(form.nameKey);
  return { title: { absolute: name, template: `%s | ${name}` } };
}

/**
 * Everything belonging to one form (the form, its results) shares this app
 * bar: the logo goes to the form's landing page, falling back to the
 * dataportal.se home page, and only the form's locales are offered.
 *
 * Proxy rewrites land per-form subdomains here too, so the form is known on
 * the server without reading the host.
 */
export default async function FormLayout({
  children,
  params,
}: LayoutProps<"/[locale]/form/[formId]">) {
  const { formId } = await params;
  const locale = await getLocale();
  const form = getFormById(formId, locale);

  if (!form) {
    // Unknown form, or one that does not support this locale
    notFound();
  }

  const t = await createFormTranslator(locale, form.id);
  const logoLink = getLogoLink(form, locale);

  return (
    <>
      <SiteHeader
        locale={locale}
        supportedLocales={getFormLocales(form)}
        logo={{
          href: logoLink.href,
          // Opens in a new tab: leaving would lose answers in progress.
          ariaLabel: logoLink.toFormPage
            ? t("common.logoFormAriaLabel", { name: t(form.nameKey) })
            : t("common.logoAriaLabelNewTab"),
          newTab: true,
        }}
      />
      {children}
    </>
  );
}
