"use cache";

/**
 * Developer index - plain list of registered forms.
 *
 * The public landing page lives in the client's CMS and links straight
 * to the per-form info pages. This route is a convenience for developers,
 * so it is intentionally unlocalized and unstyled beyond the basics.
 */

import { cacheLife } from "next/cache";
import { setRequestLocale } from "next-intl/server";
import { getFormLocales, getFormSlug, getForms } from "@/forms";
import { Link as IntlLink, routing } from "@/i18n/routing";

export async function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function HomePage({ params }: Props) {
  cacheLife("max");
  const { locale } = await params;
  setRequestLocale(locale);

  const forms = getForms().filter((form) =>
    getFormLocales(form).includes(locale),
  );

  return (
    <main className="flex min-h-[calc(100svh-var(--nav-height))] flex-col bg-digg-background px-10 py-10">
      <h1 className="text-xl font-bold mb-4">Forms</h1>
      <ul className="list-disc pl-6 space-y-2">
        {forms.map((form) => {
          const formSlug = getFormSlug(form.id, locale);
          if (!formSlug) return null;
          return (
            <li key={form.id}>
              <IntlLink
                href={{
                  pathname: "/form/[formSlug]",
                  params: { formSlug },
                }}
                className="underline"
              >
                {form.id}
              </IntlLink>{" "}
              <span className="text-muted-foreground">/{formSlug}</span>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
