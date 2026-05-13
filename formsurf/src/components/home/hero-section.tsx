"use client";

import { ArrowRightIcon, BookOpenIcon, CircleHelpIcon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { InfoDialog } from "@/components/home/info-dialog";
import { TrustModelDialog } from "@/components/home/trust-model-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getFormSlug } from "@/forms/slugs";
import { Link as IntlLink } from "@/i18n/routing";

export function HeroSection() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isTrustModelOpen, setIsTrustModelOpen] = useState(false);
  const t = useTranslations("home");
  const locale = useLocale();
  const formSlug =
    getFormSlug("ai-risk-assessment", locale) ?? "self-assessment";

  return (
    <>
      <div className="flex lg:flex-row flex-col items-end justify-between gap-4 px-10 py-10 w-full">
        <div className="lg:w-[50%] w-full">
          <Badge variant="outline" className="bg-digg-green text-white mb-2">
            {t("badge")}
          </Badge>
          <h1 className="text-2xl font-bold mb-2 leading-tight font-heading text-digg-text">
            {t("title")}
          </h1>
          <p className="text-md mt-4 text-digg-text">{t("description")}</p>
          <div className="flex flex-col md:flex-row gap-4 mt-8 flex-wrap">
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
            <Button className="text-md" size="lg" variant="default" asChild>
              <IntlLink
                href={{
                  pathname: "/form/[formSlug]",
                  params: { formSlug },
                }}
                aria-label={t("startSelfAssessment")}
                className="relative pr-14 group"
              >
                {t("startSelfAssessment")}
                <ArrowRightIcon className="w-6 h-6 text-white" />
              </IntlLink>
            </Button>
          </div>
        </div>
        <div className="lg:w-96">
          <p className="text-sm text-muted-foreground">
            {t("developedBy")}{" "}
            <Link
              className="text-muted-foreground underline"
              href="https://www.digg.se"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("diggName")}
            </Link>
            ,{" "}
            <Link
              className="text-muted-foreground underline"
              href="https://www.digdir.no"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("digdirName")}
            </Link>{" "}
            {t("conjunctionAnd")}{" "}
            <Link
              className="text-muted-foreground underline"
              href="https://www.dvv.fi"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("dvvName")}
            </Link>{" "}
            <br />
            <br />
            {t("fundedBy")}
            <br />
            <br />
            <IntlLink href="/about" className="text-sm underline">
              {t("about")}
            </IntlLink>
          </p>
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
