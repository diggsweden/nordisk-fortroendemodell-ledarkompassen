"use client";

import { BookOpenIcon, CircleHelpIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { InfoDialog } from "@/components/home/info-dialog";
import { TrustModelDialog } from "@/components/home/trust-model-dialog";
import { Button } from "@/components/ui/button";

type Props = {
  /** Show the trust-model background dialog (ai-risk-assessment only). */
  showTrustModel: boolean;
};

/**
 * Dialog triggers for the form info page: "How the AI assistant works"
 * for every form, plus the trust-model background dialog where relevant.
 */
export function FormInfoActions({ showTrustModel }: Props) {
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isTrustModelOpen, setIsTrustModelOpen] = useState(false);
  const t = useTranslations("home");

  return (
    <>
      <div className="flex flex-col md:flex-row gap-4 flex-wrap">
        <Button
          size="lg"
          variant="outline"
          onClick={() => setIsInfoOpen(true)}
          aria-label={t("howAiAssistantWorks")}
          className="text-md"
        >
          <CircleHelpIcon className="w-6 h-6 text-primary" />
          {t("howAiAssistantWorks")}
        </Button>
        {showTrustModel && (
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
      </div>

      <InfoDialog open={isInfoOpen} onOpenChange={setIsInfoOpen} />
      {showTrustModel && (
        <TrustModelDialog
          open={isTrustModelOpen}
          onOpenChange={setIsTrustModelOpen}
        />
      )}
    </>
  );
}
