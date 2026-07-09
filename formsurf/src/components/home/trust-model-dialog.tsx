"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import trustModelImage from "./assets/nordic-trust-model.png";

type TrustModelDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function TrustModelDialog({
  open,
  onOpenChange,
}: TrustModelDialogProps) {
  const t = useTranslations("home.trustModel");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <div className="grid w-full gap-6 md:grid-cols-2 md:gap-8">
          <div className="flex flex-col gap-4">
            <DialogTitle className="text-xl font-medium font-heading">
              {t("title")}
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              {t("description")}
            </DialogDescription>
          </div>
          <div className="flex items-center justify-center">
            <Image
              src={trustModelImage}
              alt={t("diagramAlt")}
              className="h-auto w-full max-w-md rounded-lg"
              sizes="(min-width: 768px) 28rem, 100vw"
              placeholder="blur"
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
