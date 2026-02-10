"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { StarIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

const ANSWER_OPTIONS = ["yes", "no", "unsure"] as const;

const feedbackSchema = z.object({
  rating: z.number().min(0).max(5),
  registerAnswer: z.enum(["yes", "no", "unsure", ""]),
  guidanceAnswer: z.enum(["yes", "no", "unsure", ""]),
  developMoreAnswer: z.enum(["yes", "no", "unsure", ""]),
  comment: z.string(),
});

type FeedbackData = z.infer<typeof feedbackSchema>;

type FeedbackFormProps = {
  onSubmitSuccessAction?: () => void;
};

export function FeedbackForm({ onSubmitSuccessAction }: FeedbackFormProps) {
  const t = useTranslations("resultsPage.feedbackForm");

  const [hoveredRating, setHoveredRating] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(false);
  const starGroupRef = useRef<HTMLFieldSetElement>(null);

  const { handleSubmit, watch, setValue, register } = useForm<FeedbackData>({
    resolver: zodResolver(feedbackSchema),
    defaultValues: {
      rating: 0,
      registerAnswer: "",
      guidanceAnswer: "",
      developMoreAnswer: "",
      comment: "",
    },
  });

  const rating = watch("rating");
  const registerAnswer = watch("registerAnswer");
  const guidanceAnswer = watch("guidanceAnswer");
  const developMoreAnswer = watch("developMoreAnswer");

  function onSubmit(data: FeedbackData) {
    setError(false);

    try {
      const paq = (window as unknown as { _paq?: unknown[][] })._paq;
      if (!paq) {
        setError(true);
        return;
      }

      // Track star rating
      if (data.rating > 0) {
        paq.push(["trackEvent", "Feedback", "Rating", "Stars", data.rating]);
      }

      // Track register question answer
      if (data.registerAnswer) {
        paq.push(["trackEvent", "Feedback", "Register", data.registerAnswer]);
      }

      // Track guidance question answer
      if (data.guidanceAnswer) {
        paq.push(["trackEvent", "Feedback", "Guidance", data.guidanceAnswer]);
      }

      // Track develop more question answer
      if (data.developMoreAnswer) {
        paq.push([
          "trackEvent",
          "Feedback",
          "DevelopMore",
          data.developMoreAnswer,
        ]);
      }

      // Track free-text comment content
      if (data.comment.trim().length > 0) {
        paq.push(["trackEvent", "Feedback", "Comment", data.comment.trim()]);
      }

      setSubmitted(true);
      onSubmitSuccessAction?.();
    } catch {
      setError(true);
    }
  }

  if (submitted) {
    return (
      <div
        className="rounded-lg border border-green-200 bg-green-50 p-6 text-center"
        aria-live="polite"
      >
        <p className="text-xl font-semibold text-green-800">
          {t("success.title")}
        </p>
        <p className="mt-2 text-green-700">{t("success.body")}</p>
      </div>
    );
  }

  return (
    <div>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        {/* Star rating */}
        <fieldset
          ref={starGroupRef}
          className="flex flex-wrap items-center gap-1"
          onMouseLeave={() => setHoveredRating(0)}
        >
          <legend className="mb-2 text-md font-medium text-brown-800">
            {t("rating.label")}
          </legend>
          {STAR_VALUES.map((value) => {
            const isSelected = rating === value;
            const isActive =
              hoveredRating > 0 ? value <= hoveredRating : value <= rating;
            return (
              <label
                key={value}
                className={cn(
                  "cursor-pointer rounded-md p-1 transition-colors has-focus-visible:outline-none has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2",
                  isActive ? "text-amber-500" : "text-gray-300",
                )}
                onMouseEnter={() => setHoveredRating(value)}
              >
                <input
                  type="radio"
                  name="star-rating"
                  value={value}
                  checked={isSelected}
                  onChange={() => setValue("rating", value)}
                  tabIndex={
                    isSelected || (rating === 0 && value === 1) ? 0 : -1
                  }
                  aria-label={t("rating.ariaLabel", { value })}
                  className="sr-only"
                />
                <StarIcon
                  className="size-8"
                  fill={isActive ? "currentColor" : "none"}
                  aria-hidden="true"
                />
              </label>
            );
          })}
          {rating > 0 && (
            <span
              className="ml-2 self-center text-sm text-brown-600"
              aria-live="polite"
            >
              {t("rating.valueLabel", { value: rating })}
            </span>
          )}
        </fieldset>

        {/* Register question — Yes / No / Unsure */}
        <fieldset>
          <legend className="mb-2 text-md font-medium text-brown-800">
            {t("registerQuestion.label")}
          </legend>
          <div className="flex flex-wrap gap-4">
            {(["yes", "no", "unsure"] as const).map((option) => (
              <label
                key={option}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm transition-colors",
                  "has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2",
                  registerAnswer === option
                    ? "border-brown-600 bg-brown-600 text-white"
                    : "border-gray-200 text-gray-600 hover:border-gray-400",
                )}
              >
                <input
                  type="radio"
                  name="registerAnswer"
                  value={option}
                  checked={registerAnswer === option}
                  onChange={() => setValue("registerAnswer", option)}
                  className="sr-only"
                />
                {t(`registerQuestion.options.${option}`)}
              </label>
            ))}
          </div>
        </fieldset>

        {/* Guidance question — Yes / No / Unsure */}
        <fieldset>
          <legend className="mb-2 text-md font-medium text-brown-800">
            {t("guidance.label")}
          </legend>
          <div className="flex flex-wrap gap-4">
            {ANSWER_OPTIONS.map((option) => (
              <label
                key={option}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm transition-colors",
                  "has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2",
                  guidanceAnswer === option
                    ? "border-brown-600 bg-brown-600 text-white"
                    : "border-gray-200 text-gray-600 hover:border-gray-400",
                )}
              >
                <input
                  type="radio"
                  name="guidanceAnswer"
                  value={option}
                  checked={guidanceAnswer === option}
                  onChange={() => setValue("guidanceAnswer", option)}
                  className="sr-only"
                />
                {t(`guidance.options.${option}`)}
              </label>
            ))}
          </div>
        </fieldset>

        {/* Develop more question — Yes / No / Unsure */}
        <fieldset>
          <legend className="mb-2 text-md font-medium text-brown-800">
            {t("developMore.label")}
          </legend>
          <div className="flex flex-wrap gap-4">
            {ANSWER_OPTIONS.map((option) => (
              <label
                key={option}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm transition-colors",
                  "has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2",
                  developMoreAnswer === option
                    ? "border-brown-600 bg-brown-600 text-white"
                    : "border-gray-200 text-gray-600 hover:border-gray-400",
                )}
              >
                <input
                  type="radio"
                  name="developMoreAnswer"
                  value={option}
                  checked={developMoreAnswer === option}
                  onChange={() => setValue("developMoreAnswer", option)}
                  className="sr-only"
                />
                {t(`developMore.options.${option}`)}
              </label>
            ))}
          </div>
        </fieldset>

        {/* Free-text comment */}
        <div>
          <Label htmlFor="feedback-comment" className="mb-2">
            {t("comment.label")}
          </Label>
          <p className="mb-2 text-sm text-brown-600">
            {t("comment.privacyNote")}
          </p>
          <Textarea
            id="feedback-comment"
            {...register("comment")}
            placeholder={t("comment.placeholder")}
            aria-describedby="feedback-comment-privacy"
            rows={4}
          />
        </div>

        {/* Error message */}
        {error && (
          <p className="text-sm text-red-600" role="alert">
            {t("error")}
          </p>
        )}

        {/* Submit */}
        <Button type="submit">{t("submit")}</Button>
      </form>
    </div>
  );
}
