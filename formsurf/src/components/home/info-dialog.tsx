"use client";

import Image, { type StaticImageData } from "next/image";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
} from "@/components/ui/carousel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import askImage from "./assets/ask.jpg";
import highlightImage from "./assets/highlight.jpg";
import languageImage from "./assets/language.jpg";
import suggestionsImage from "./assets/suggestions.jpg";
import uploadImage from "./assets/upload.jpg";
import voiceImage from "./assets/voice.jpg";

type TabId = "ask" | "highlight" | "fill-in" | "upload" | "voice" | "language";

type TabContent = {
  id: TabId;
  labelKey: string;
  image: StaticImageData;
  titleKey: string;
  descKey: string;
  imageClassName?: string;
};

const tabContent: TabContent[] = [
  {
    id: "ask",
    labelKey: "tabAsk",
    image: askImage,
    titleKey: "ask.title",
    descKey: "ask.description",
  },
  {
    id: "highlight",
    labelKey: "tabHighlight",
    image: highlightImage,
    titleKey: "highlight.title",
    descKey: "highlight.description",
  },
  {
    id: "fill-in",
    labelKey: "tabFillIn",
    image: suggestionsImage,
    titleKey: "fillIn.title",
    descKey: "fillIn.description",
  },
  {
    id: "upload",
    labelKey: "tabUpload",
    image: uploadImage,
    titleKey: "upload.title",
    descKey: "upload.description",
  },
  {
    id: "voice",
    labelKey: "tabVoice",
    image: voiceImage,
    titleKey: "voice.title",
    descKey: "voice.description",
  },
  {
    id: "language",
    labelKey: "tabLanguage",
    image: languageImage,
    titleKey: "language.title",
    descKey: "language.description",
    imageClassName: "scale-110",
  },
];

function TabPanel({
  tab,
  t,
}: {
  tab: TabContent;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <>
      <div className="w-full aspect-video bg-background rounded-lg flex items-center justify-center overflow-hidden">
        <Image
          src={tab.image}
          alt={t(tab.titleKey)}
          width={500}
          height={250}
          className={cn("object-cover", tab.imageClassName)}
        />
      </div>
      <h3 className="text-xl font-bold font-heading">{t(tab.titleKey)}</h3>
      <p className="text-sm text-muted-foreground">{t(tab.descKey)}</p>
    </>
  );
}

type InfoDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function InfoDialog({ open, onOpenChange }: InfoDialogProps) {
  const [activeTab, setActiveTab] = useState<TabId>("ask");
  const [carouselApi, setCarouselApi] = useState<CarouselApi>();
  const [currentSlide, setCurrentSlide] = useState(0);
  const t = useTranslations("home.dialog");

  useEffect(() => {
    if (!carouselApi) return;

    const onSelect = () => {
      setCurrentSlide(carouselApi.selectedScrollSnap());
    };

    onSelect();
    carouselApi.on("select", onSelect);

    return () => {
      carouselApi.off("select", onSelect);
    };
  }, [carouselApi]);

  const scrollTo = useCallback(
    (index: number) => {
      carouselApi?.scrollTo(index);
    },
    [carouselApi],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mobile layout: carousel */}
        <div className="flex flex-col gap-4 overflow-hidden md:hidden">
          <DialogTitle className="text-xl font-medium font-heading">
            {t("title")}
          </DialogTitle>
          <p className="text-sm text-muted-foreground">{t("description")}</p>

          <Carousel className="w-full" setApi={setCarouselApi}>
            <CarouselContent>
              {tabContent.map((tab) => (
                <CarouselItem key={tab.id}>
                  <div className="flex flex-col items-start gap-4 bg-muted p-4 rounded-lg">
                    <TabPanel tab={tab} t={t} />
                  </div>
                </CarouselItem>
              ))}
            </CarouselContent>
          </Carousel>

          {/* Dot indicators */}
          <div className="flex items-center justify-center gap-2">
            {tabContent.map((tab, index) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => scrollTo(index)}
                aria-label={t(tab.labelKey)}
                className={cn(
                  "size-2.5 rounded-full transition-colors",
                  currentSlide === index
                    ? "bg-foreground"
                    : "bg-foreground/25 hover:bg-foreground/50",
                )}
              />
            ))}
          </div>
        </div>

        {/* Desktop layout: tabbed two-column */}
        <div className="hidden md:grid md:grid-cols-2 w-full min-h-[500px]">
          <div className="flex flex-col items-start justify-start gap-4 p-6">
            <DialogTitle className="text-xl font-medium font-heading">
              {t("title")}
            </DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
            <div className="flex flex-col items-start justify-start gap-2 w-full">
              {tabContent.map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`text-sm text-left w-full rounded-md px-4 py-2 transition-colors ${
                    activeTab === tab.id ? "bg-muted" : "hover:bg-muted"
                  }`}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col items-start justify-start gap-4 bg-muted p-6 pt-10 rounded-r-lg">
            {tabContent.map((tab) =>
              activeTab === tab.id ? (
                <TabPanel key={tab.id} tab={tab} t={t} />
              ) : null,
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
