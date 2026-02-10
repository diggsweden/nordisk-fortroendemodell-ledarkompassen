"use client";

import { MessageSquareIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";

import { FeedbackForm } from "@/components/feedback/feedback-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function FeedbackModal() {
  const t = useTranslations("resultsPage.feedbackForm");
  const [open, setOpen] = useState(false);

  const handleSubmitSuccess = useCallback(() => {
    // Auto-close the modal after a brief delay so the user sees the success message
    setTimeout(() => {
      setOpen(false);
    }, 2000);
  }, []);

  return (
    <>
      {/* Sticky side tab — fixed to the right edge of the viewport */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("stickyTab")}
        className="fixed right-0 top-1/2 z-40 -translate-y-1/2 rounded-l-md bg-brown-600 px-2 py-3 text-white shadow-lg transition-colors hover:bg-brown-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <span className="flex items-center gap-1.5 [writing-mode:vertical-lr] rotate-180 text-sm font-medium">
          <MessageSquareIcon className="size-4" aria-hidden="true" />
          {t("stickyTab")}
        </span>
      </button>

      {/* Bottom page button — replaces the inline form position */}
      <div className="mt-8 text-center">
        <Button onClick={() => setOpen(true)}>
          <MessageSquareIcon className="size-4" aria-hidden="true" />
          {t("openButton")}
        </Button>
      </div>

      {/* Dialog modal containing the feedback form */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>
          <FeedbackForm onSubmitSuccessAction={handleSubmitSuccess} />
        </DialogContent>
      </Dialog>
    </>
  );
}
