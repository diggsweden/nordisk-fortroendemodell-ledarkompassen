"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { StarIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const TOPIC_KEYS = [
  "transparency",
  "guidance",
  "developMore",
  "otherTrustModel",
] as const;

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

const feedbackSchema = z.object({
  rating: z.number().min(0).max(5),
  registerAnswer: z.enum(["yes", "no", "unsure", ""]),
  selectedTopics: z.array(z.enum(TOPIC_KEYS)),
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
  const starGroupRef = useRef<HTMLFieldSetElement>(null);

  const { handleSubmit, watch, setValue, control, register } =
    useForm<FeedbackData>({
      resolver: zodResolver(feedbackSchema),
      defaultValues: {
        rating: 0,
        registerAnswer: "",
        selectedTopics: [],
        comment: "",
      },
    });

  const rating = watch("rating");
  const registerAnswer = watch("registerAnswer");

  /**
   * Arrow-key navigation for the star radio group.
   * Left/Up = previous star, Right/Down = next star, Home/End = first/last.
   */
  const handleStarKeyDown = useCallback(
    (e: React.KeyboardEvent, value: number) => {
      let nextValue: number | null = null;

      switch (e.key) {
        case "ArrowRight":
        case "ArrowDown":
          nextValue = value < 5 ? value + 1 : 1;
          break;
        case "ArrowLeft":
        case "ArrowUp":
          nextValue = value > 1 ? value - 1 : 5;
          break;
        case "Home":
          nextValue = 1;
          break;
        case "End":
          nextValue = 5;
          break;
        default:
          return;
      }

      e.preventDefault();
      setValue("rating", nextValue);

      // Move focus to the newly selected star button
      const group = starGroupRef.current;
      if (group) {
        const buttons =
          group.querySelectorAll<HTMLButtonElement>('[role="radio"]');
        buttons[nextValue - 1]?.focus();
      }
    },
    [setValue]
  );

  function onSubmit(data: FeedbackData) {
    const paq = (window as unknown as { _paq?: unknown[][] })._paq;
    if (!paq) {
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

    // Track each selected topic
    for (const topic of data.selectedTopics) {
      paq.push(["trackEvent", "Feedback", "Topic", topic]);
    }

    // Track free-text comment content
    if (data.comment.trim().length > 0) {
      paq.push(["trackEvent", "Feedback", "Comment", data.comment.trim()]);
    }

    setSubmitted(true);
    onSubmitSuccessAction?.();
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
                  isActive ? "text-amber-500" : "text-gray-300"
                )}
                onMouseEnter={() => setHoveredRating(value)}
              >
                <input
                  type="radio"
                  name="star-rating"
                  value={value}
                  checked={isSelected}
                  onChange={() => setValue("rating", value)}
                  onKeyDown={(e) => handleStarKeyDown(e, value)}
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
                    : "border-gray-200 text-gray-600 hover:border-gray-400"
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

        {/* Checkbox topics */}
        <fieldset>
          <legend className="mb-2 text-md font-medium text-brown-800">
            {t("topics.label")}
          </legend>
          <div className="space-y-3">
            <Controller
              control={control}
              name="selectedTopics"
              render={({ field }) => (
                <>
                  {TOPIC_KEYS.map((topic) => (
                    <div key={topic} className="flex items-center gap-3">
                      <Checkbox
                        id={`topic-${topic}`}
                        checked={field.value.includes(topic)}
                        onCheckedChange={(checked) => {
                          const next = checked
                            ? [...field.value, topic]
                            : field.value.filter((t) => t !== topic);
                          field.onChange(next);
                        }}
                      />
                      <Label
                        htmlFor={`topic-${topic}`}
                        className="cursor-pointer"
                      >
                        {t(`topics.options.${topic}`)}
                      </Label>
                    </div>
                  ))}
                </>
              )}
            />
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

        {/* Submit */}
        <Button type="submit">{t("submit")}</Button>
      </form>
    </div>
  );
}
