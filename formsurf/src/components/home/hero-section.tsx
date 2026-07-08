"use client";

import { ArrowRightIcon, BookOpenIcon, CircleHelpIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { InfoDialog } from "@/components/home/info-dialog";
import { TrustModelDialog } from "@/components/home/trust-model-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getFormSlug } from "@/forms/slugs";
import { Link as IntlLink } from "@/i18n/routing";

type FormCard = {
  formId: string;
  fallbackSlug: string;
  messageKey: "aiRiskAssessment" | "hcgSelfAssessment";
};

const FORM_CARDS: FormCard[] = [
  {
    formId: "ai-risk-assessment",
    fallbackSlug: "self-assessment",
    messageKey: "aiRiskAssessment",
  },
  {
    formId: "hcg-self-assessment",
    fallbackSlug: "human-centric-governance",
    messageKey: "hcgSelfAssessment",
  },
];

export function HeroSection() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isTrustModelOpen, setIsTrustModelOpen] = useState(false);
  const t = useTranslations("home");
  const locale = useLocale();

  return (
    <>
      <div className="flex flex-col gap-8 px-10 py-10 w-full">
        <div className="max-w-3xl">
          <Badge variant="outline" className="bg-digg-green text-white mb-2">
            {t("badge")}
          </Badge>
          <h1 className="text-2xl font-bold mb-2 leading-tight font-heading text-digg-text">
            {t("title")}
          </h1>
          <p className="text-md mt-4 text-digg-text">{t("intro")}</p>
          <div className="mt-6">
            <Button
              size="lg"
              variant="outline"
              onClick={() => setIsDialogOpen(true)}
              aria-label={t("howAiAssistantWorks")}
              className="text-md"
            >
              <CircleHelpIcon className="w-6 h-6 text-primary" />
              {t("howAiAssistantWorks")}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {FORM_CARDS.map(({ formId, fallbackSlug, messageKey }) => {
            const formSlug = getFormSlug(formId, locale) ?? fallbackSlug;
            return (
              <Card key={formId} className="flex flex-col">
                <CardHeader>
                  <CardTitle className="font-heading text-digg-text">
                    {t(`forms.${messageKey}.title`)}
                  </CardTitle>
                  <CardDescription className="text-digg-text">
                    {t(`forms.${messageKey}.description`)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="mt-auto" />
                <CardFooter className="flex flex-col md:flex-row gap-4 items-start md:items-center">
                  <Button
                    className="text-md"
                    size="lg"
                    variant="default"
                    asChild
                  >
                    <IntlLink
                      href={{
                        pathname: "/form/[formSlug]",
                        params: { formSlug },
                      }}
                      aria-label={t(`forms.${messageKey}.cta`)}
                      className="relative pr-14 group"
                    >
                      {t(`forms.${messageKey}.cta`)}
                      <ArrowRightIcon className="w-6 h-6 text-white" />
                    </IntlLink>
                  </Button>
                  {formId === "ai-risk-assessment" && (
                    <Button
                      size="lg"
                      variant="outline"
                      onClick={() => setIsTrustModelOpen(true)}
                      aria-label={t("trustModel.buttonLabel")}
                      className="text-md"
                    >
                      <BookOpenIcon className="w-6 h-6 text-primary" />
                      {t("trustModel.buttonLabel")}
                    </Button>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </div>

      <InfoDialog open={isDialogOpen} onOpenChange={setIsDialogOpen} />
      <TrustModelDialog
        open={isTrustModelOpen}
        onOpenChange={setIsTrustModelOpen}
      />
    </>
  );
}
