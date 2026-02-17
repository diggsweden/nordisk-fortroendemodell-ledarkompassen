"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getFormIdBySlug, getFormSlug } from "@/forms/slugs";
import { locales, usePathname, useRouter } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/**
 * Client component for switching between available locales.
 * Uses the existing shadcn Select component with next-intl routing.
 */
export function LanguageSelector({ locale }: { locale: string }) {
  const t = useTranslations("localeSwitcher");
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const [isPending, startTransition] = useTransition();

  function onValueChange(nextLocale: string) {
    startTransition(() => {
      let nextParams = params;

      // Translate the form slug to the target locale
      const currentSlug = params.formSlug;
      if (typeof currentSlug === "string") {
        const formId = getFormIdBySlug(currentSlug, locale);
        if (formId) {
          const newSlug = getFormSlug(formId, nextLocale);
          if (newSlug) {
            nextParams = { ...params, formSlug: newSlug };
          }
        }
      }

      router.replace(
        // @ts-expect-error -- pathname and params always match for current route
        { pathname, params: nextParams },
        { locale: nextLocale },
      );
    });
  }

  return (
    <Select
      defaultValue={locale}
      onValueChange={onValueChange}
      disabled={isPending}
    >
      <SelectTrigger
        className={cn("w-auto", isPending && "opacity-50")}
        aria-label={t("label")}
      >
        <SelectValue>{t("locale", { locale: locale })}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {locales.map((cur) => (
          <SelectItem key={cur} value={cur}>
            {t("locale", { locale: cur })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
