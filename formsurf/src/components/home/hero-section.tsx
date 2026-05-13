"use client";

import { ArrowRightIcon, CircleHelpIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { InfoDialog } from "@/components/home/info-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getFormSlug } from "@/forms/slugs";
import { Link as IntlLink } from "@/i18n/routing";

export function HeroSection() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const t = useTranslations("home");
  const locale = useLocale();
  const formSlug =
    getFormSlug("hcg-self-assessment", locale) ?? "human-centric-governance";

  return (
    <>
      <div>
        <Badge variant="outline" className="bg-digg-green text-white mb-2">
          {t("badge")}
        </Badge>
        <h1 className="text-3xl lg:text-4xl font-bold mb-4 leading-tight font-heading text-digg-text">
          {t("title")}
        </h1>
        <p className="text-lg text-digg-text mb-6">{t("intro")}</p>
        <div className="space-y-4 text-digg-text mb-8">
          <p>{t("bodyParagraph1")}</p>
          <p>{t("bodyParagraph2")}</p>
          <p>{t("bodyParagraph3")}</p>
        </div>
        <div className="flex flex-col md:flex-row gap-3 flex-wrap">
          <Button className="text-md" size="lg" variant="default" asChild>
            <IntlLink
              href={{ pathname: "/form/[formSlug]", params: { formSlug } }}
              aria-label={t("startSelfAssessment")}
              className="relative pr-14 group"
            >
              {t("startSelfAssessment")}
              <ArrowRightIcon className="w-6 h-6 text-white" />
            </IntlLink>
          </Button>
          <Button className="text-md" size="lg" variant="outline" asChild>
            <IntlLink
              href="/assistant"
              aria-label={t("askQuestions")}
              className="relative pr-14 group"
            >
              {t("askQuestions")}
              <ArrowRightIcon className="w-6 h-6" />
            </IntlLink>
          </Button>
        </div>
        <p className="mt-3 text-sm text-muted-foreground max-w-prose leading-snug">
          {t("twoWaysHelper")}
        </p>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setIsDialogOpen(true)}
          aria-label={t("howAiAssistantWorks")}
          className="mt-3 text-sm text-digg-text underline underline-offset-4 hover:bg-transparent px-0"
        >
          <CircleHelpIcon className="w-4 h-4 text-primary" />
          {t("howAiAssistantWorks")}
        </Button>
      </div>

      <InfoDialog open={isDialogOpen} onOpenChange={setIsDialogOpen} />
    </>
  );
}
