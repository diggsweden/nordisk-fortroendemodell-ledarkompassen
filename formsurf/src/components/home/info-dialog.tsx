"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import askImage from "./assets/ask.jpg";
import highlightImage from "./assets/highlight.jpg";
import languageImage from "./assets/language.jpg";
import suggestionsImage from "./assets/suggestions.jpg";
import uploadImage from "./assets/upload.jpg";
import voiceImage from "./assets/voice.jpg";

type TabId = "ask" | "highlight" | "fill-in" | "upload" | "voice" | "language";

type InfoDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function InfoDialog({ open, onOpenChange }: InfoDialogProps) {
  const [activeTab, setActiveTab] = useState<TabId>("ask");
  const t = useTranslations("home.dialog");

  const tabs: { id: TabId; labelKey: string }[] = [
    { id: "ask", labelKey: "tabAsk" },
    { id: "highlight", labelKey: "tabHighlight" },
    { id: "fill-in", labelKey: "tabFillIn" },
    { id: "upload", labelKey: "tabUpload" },
    { id: "voice", labelKey: "tabVoice" },
    { id: "language", labelKey: "tabLanguage" },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <div className="grid grid-cols-1 md:grid-cols-2 w-full min-h-[500px]">
          <div className="flex flex-col items-start justify-start gap-4 p-6">
            <DialogTitle className="text-xl font-medium font-heading">
              {t("title")}
            </DialogTitle>
            <p className="text-sm text-muted-foreground">{t("description")}</p>
            <div className="flex flex-row md:flex-col items-start justify-start gap-2 w-full">
              {tabs.map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`text-sm text-left sm:w-full rounded-md px-4 py-2 transition-colors ${
                    activeTab === tab.id ? "bg-muted" : "hover:bg-muted"
                  }`}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col items-start justify-start gap-4 bg-muted p-6 pt-10 rounded-r-lg">
            {activeTab === "ask" && (
              <>
                <div className="w-full aspect-video bg-background rounded-lg flex items-center justify-center overflow-hidden">
                  <Image
                    src={askImage}
                    alt={t("ask.title")}
                    width={500}
                    height={250}
                    className="object-cover"
                  />
                </div>
                <h3 className="text-xl font-bold font-heading">
                  {t("ask.title")}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t("ask.description")}
                </p>
              </>
            )}
            {activeTab === "highlight" && (
              <>
                <div className="w-full aspect-video bg-background rounded-lg flex items-center justify-center overflow-hidden">
                  <Image
                    src={highlightImage}
                    alt={t("highlight.title")}
                    width={500}
                    height={250}
                    className="object-cover"
                  />
                </div>
                <h3 className="text-xl font-bold font-heading">
                  {t("highlight.title")}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t("highlight.description")}
                </p>
              </>
            )}
            {activeTab === "fill-in" && (
              <>
                <div className="w-full aspect-video bg-background rounded-lg flex items-center justify-center overflow-hidden">
                  <Image
                    src={suggestionsImage}
                    alt={t("fillIn.title")}
                    width={500}
                    height={250}
                    className="object-cover"
                  />
                </div>
                <h3 className="text-xl font-bold font-heading">
                  {t("fillIn.title")}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t("fillIn.description")}
                </p>
              </>
            )}
            {activeTab === "upload" && (
              <>
                <div className="w-full aspect-video bg-background rounded-lg flex items-center justify-center overflow-hidden">
                  <Image
                    src={uploadImage}
                    alt={t("upload.title")}
                    width={500}
                    height={250}
                    className="object-cover"
                  />
                </div>
                <h3 className="text-xl font-bold font-heading">
                  {t("upload.title")}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t("upload.description")}
                </p>
              </>
            )}
            {activeTab === "voice" && (
              <>
                <div className="w-full aspect-video bg-background rounded-lg flex items-center justify-center overflow-hidden">
                  <Image
                    src={voiceImage}
                    alt={t("voice.title")}
                    width={500}
                    height={250}
                    className="object-cover"
                  />
                </div>
                <h3 className="text-xl font-bold font-heading">
                  {t("voice.title")}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t("voice.description")}
                </p>
              </>
            )}
            {activeTab === "language" && (
              <>
                <div className="w-full aspect-video bg-background rounded-lg flex items-center justify-center overflow-hidden">
                  <Image
                    src={languageImage}
                    alt={t("language.title")}
                    width={500}
                    height={250}
                    className="object-cover scale-115"
                  />
                </div>
                <h3 className="text-xl font-bold font-heading">
                  {t("language.title")}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t("language.description")}
                </p>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
