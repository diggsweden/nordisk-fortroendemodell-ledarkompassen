import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { getSafeRedirectUrl } from "@/lib/auth";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("loginPage");
  return {
    title: t("metaTitle"),
  };
}

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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

export default async function LoginPage({
  searchParams,
}: PageProps<"/[locale]/login">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-form-background px-4 py-12">
      <Suspense>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
