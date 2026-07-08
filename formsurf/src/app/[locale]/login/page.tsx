import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { getSafeRedirectUrl } from "@/lib/auth";
import { LoginForm } from "./login-form";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ redirect?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("loginPage");
  return {
    title: t("metaTitle"),
  };
}

async function LoginContent({
  searchParams,
}: {
  searchParams: Props["searchParams"];
}) {
  const { redirect } = await searchParams;
  const redirectTo = getSafeRedirectUrl(redirect);
  const t = await getTranslations("loginPage");

  return (
    <div className="flex flex-col items-center gap-8">
      <h1 className="text-2xl font-semibold text-brown-800">{t("title")}</h1>
      <LoginForm redirectTo={redirectTo} />
    </div>
  );
}

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <main className="flex flex-1 items-center justify-center bg-form-background px-4 py-12">
      <Suspense>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
