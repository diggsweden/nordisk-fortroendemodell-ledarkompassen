/**
 * Developer index - plain list of registered forms.
 *
 * The public landing page lives in the client's CMS and links straight
 * to the per-form info pages. This route is a convenience for developers,
 * so it is intentionally unlocalized and unstyled beyond the basics.
 */

import { getLocale } from "next-intl/server";
import { getFormLocales, getForms } from "@/forms";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export async function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function HomePage() {
  const locale = await getLocale();

  const forms = getForms().filter((form) =>
    getFormLocales(form).includes(locale),
  );

  return (
    <main className="flex min-h-[calc(100svh-var(--nav-height))] flex-col bg-digg-background px-10 py-10">
      <h1 className="text-xl font-bold mb-4">Forms</h1>
      <ul className="list-disc pl-6 space-y-2">
        {forms.map((form) => (
          <li key={form.id}>
            <Link
              href={{
                pathname: "/form/[formId]",
                params: { formId: form.id },
              }}
              className="underline"
            >
              {form.id}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
