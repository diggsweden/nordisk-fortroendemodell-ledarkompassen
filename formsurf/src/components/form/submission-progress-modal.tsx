"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { DiggSpinner } from "@/components/ai-elements/digg-spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type SubmissionProgressModalProps = {
  /**
   * True while the submission/analysis server action is pending.
   * The modal is always non-dismissible.
   */
  pendingOpen: boolean;
  /**
   * Dev-only: request opening the modal without submitting.
   * Intended to be controlled via URL query params.
   */
  debugOpenRequested?: boolean;
  className?: string;
};

function pickRandomIndex(length: number) {
  return Math.floor(Math.random() * length);
}

function pickRandomNextIndex(current: number, length: number) {
  if (length <= 1) return 0;
  let next = current;
  // Avoid immediate repeats.
  while (next === current) {
    next = pickRandomIndex(length);
  }
  return next;
}

export function SubmissionProgressModal({
  pendingOpen,
  debugOpenRequested = false,
  className,
}: SubmissionProgressModalProps) {
  const t = useTranslations("forms.submitModal");
  const open = pendingOpen || debugOpenRequested;

  const statusLines = useMemo(() => {
    const raw = (t as unknown as { raw: (key: string) => unknown }).raw(
      "statusLines"
    );
    if (!Array.isArray(raw)) return [];
    return raw.map(String).filter(Boolean);
  }, [t]);

  const statusLinesKey = statusLines.join("|");
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    if (statusLines.length === 0) return;

    // Randomize the initial line per open.
    setCurrentIndex(pickRandomIndex(statusLines.length));

    let timeoutId: number | undefined;

    const scheduleNext = () => {
      const delayMs = Math.floor(5000 + Math.random() * 10000); // 5s–15s
      timeoutId = window.setTimeout(() => {
        setCurrentIndex((prev) => pickRandomNextIndex(prev, statusLines.length));
        scheduleNext();
      }, delayMs);
    };

    scheduleNext();

    return () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [open, statusLinesKey, statusLines.length]);

  const currentLine = statusLines[currentIndex] ?? statusLines[0];

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        showCloseButton={false}
        className={cn("sm:max-w-lg", className)}
        onEscapeKeyDown={(e) => {
          e.preventDefault();
        }}
        onPointerDownOutside={(e) => {
          e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-xl text-center font-semibold mb-2">
            {t("title")}
          </DialogTitle>
          <DialogDescription className="text-base text-center max-w-sm mx-auto">
            {t("description")}
          </DialogDescription>
        </DialogHeader>

        <div
          className="flex flex-col items-center gap-4"
          aria-busy="true"
          role="status"
        >
          <DiggSpinner size={100} />
          <p
            key={`${statusLinesKey}:${currentIndex.toString()}`}
            aria-live="polite"
            aria-atomic="true"
            className={cn(
              "text-sm text-muted-foreground animate-in fade-in duration-300",
              "motion-reduce:animate-none motion-reduce:transition-none"
            )}
          >
            {currentLine ?? t("description")}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
