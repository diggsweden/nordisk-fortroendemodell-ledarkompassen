import { getTranslations } from "next-intl/server";
import { getFormLocales, getForms } from "@/forms";
import { Link } from "@/i18n/routing";
import { createFormTranslator } from "@/i18n/translator";

type FormNavigationProps = {
  locale: string;
};

/**
 * Server component that displays navigation links to available forms
 * for the current locale.
 */
export async function FormNavigation({ locale }: FormNavigationProps) {
  const t = await getTranslations("navigation");

  // Get forms that support the current locale
  const forms = getForms().filter((form) =>
    getFormLocales(form).includes(locale),
  );

  // If no forms available for this locale, don't render anything
  if (forms.length === 0) {
    return null;
  }

  // Resolve translated names for each form
  const formLinks = await Promise.all(
    forms.map(async (form) => {
      const formT = await createFormTranslator(locale, form);
      return {
        id: form.id,
        name: formT(form.nameKey),
      };
    }),
  );

  return (
    <nav className="flex flex-col items-center gap-4">
      <h2 className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
        {t("availableForms")}
      </h2>
      <ul className="flex flex-wrap justify-center gap-3">
        {formLinks.map(({ id, name }) => (
          <li key={id}>
            <Link
              href={`/form/${id}`}
              className="inline-flex items-center rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-brown-800 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
