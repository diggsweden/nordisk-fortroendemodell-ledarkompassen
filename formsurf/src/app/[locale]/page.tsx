import { getTranslations, setRequestLocale } from "next-intl/server";
import { FormNavigation } from "@/components/navigation/form-navigation";
import { LanguageSelector } from "@/components/navigation/language-selector";

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function Home({ params }: Props) {
  const { locale } = await params;

  // Enable static rendering
  setRequestLocale(locale);

  const t = await getTranslations("home");

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex min-h-screen w-full max-w-3xl flex-col items-center justify-center gap-8 py-32 px-16 bg-white dark:bg-black">
        <div className="flex flex-col items-center gap-4 text-center">
          <h1 className="text-4xl font-semibold tracking-tight text-black dark:text-zinc-50">
            {t("title")}
          </h1>
          <p className="max-w-md text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            {t("description")}
          </p>
        </div>

        {/* Form navigation */}
        <FormNavigation locale={locale} />

        {/* Language switcher */}
        <LanguageSelector />
      </main>
    </div>
  );
}
