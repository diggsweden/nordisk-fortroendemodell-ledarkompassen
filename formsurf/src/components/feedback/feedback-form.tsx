"use client";

import { ErrorMessage } from "@hookform/error-message";
import { zodResolver } from "@hookform/resolvers/zod";
import { StarIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { FormProvider, useForm, useFormContext } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

const ANSWER_OPTIONS = ["yes", "no", "unsure"] as const;

const feedbackSchema = z.object({
  rating: z.coerce.number().int().min(0).max(5),
  registerAnswer: z.enum(["yes", "no", "unsure", ""]),
  guidanceAnswer: z.enum(["yes", "no", "unsure", ""]),
  developMoreAnswer: z.enum(["yes", "no", "unsure", ""]),
  comment: z.string().optional(),
});

type FeedbackData = z.infer<typeof feedbackSchema>;

type RadioGroupProps = {
  label: string;
  name: keyof FeedbackData;
  options: { value: string; label: string }[];
};

function RadioGroup({ label, name, options }: RadioGroupProps) {
  const {
    register,
    formState: { errors },
  } = useFormContext<FeedbackData>();

  return (
    <fieldset>
      <legend className="mb-2 text-md font-medium text-brown-800">
        {label}
      </legend>
      <div className="flex flex-wrap gap-4">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm transition-colors",
              "has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2",
              "has-checked:border-brown-600 has-checked:bg-brown-600 has-checked:text-white",
              "border-digg-brown-100 text-digg-brown-100 hover:border-digg-black-100",
            )}
          >
            <input
              type="radio"
              {...register(name)}
              value={option.value}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
      <ErrorMessage
        errors={errors}
        name={name}
        render={({ message }) => (
          <p className="text-sm text-digg-error-text" role="alert">
            {message}
          </p>
        )}
      />
    </fieldset>
  );
}

function StarRating() {
  const {
    watch,
    register,
    formState: { errors },
  } = useFormContext<FeedbackData>();
  const t = useTranslations("resultsPage.feedbackForm");
  const [hoveredRating, setHoveredRating] = useState(0);
  const rating = watch("rating");
  return (
    <fieldset
      className="flex flex-wrap items-center gap-1"
      onMouseLeave={() => setHoveredRating(0)}
    >
      <legend className="mb-2 text-md font-medium text-brown-800">
        {t("rating.label")}
      </legend>
      {STAR_VALUES.map((value) => {
        const isActive =
          hoveredRating > 0 ? value <= hoveredRating : value <= rating;
        return (
          <label
            key={value}
            data-active={isActive}
            className={cn(
              "cursor-pointer rounded-md p-1 group transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2",
              // Selected stars are distinguished by fill, not hue (see the
              // `fill-currentColor` below), so one colour serves both states
              // and both clear 3:1. The previous amber/grey pair measured
              // 2.13 and 1.49 and leaned on colour alone.
              "text-digg-brown-100",
            )}
            onMouseEnter={() => setHoveredRating(value)}
          >
            <input
              type="radio"
              {...register("rating")}
              value={value}
              aria-label={t("rating.ariaLabel", { value })}
              className="sr-only"
            />
            <StarIcon
              className="size-8 group-data-[active=true]:fill-currentColor"
              fill={"none"}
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
      <ErrorMessage
        errors={errors}
        name="rating"
        render={({ message }) => (
          <p className="text-sm text-digg-error-text" role="alert">
            {message}
          </p>
        )}
      />
    </fieldset>
  );
}

type FeedbackFormProps = {
  onSubmitSuccessAction?: () => void;
};

export function FeedbackForm({ onSubmitSuccessAction }: FeedbackFormProps) {
  const t = useTranslations("resultsPage.feedbackForm");

  const methods = useForm({
    resolver: zodResolver(feedbackSchema),
    criteriaMode: "all",
    defaultValues: {
      rating: 0,
      registerAnswer: "",
      guidanceAnswer: "",
      developMoreAnswer: "",
    },
  });

  const {
    handleSubmit,
    register,
    setError,
    clearErrors,
    formState: { errors, isSubmitSuccessful, isSubmitting },
  } = methods;

  function onSubmit(data: FeedbackData) {
    clearErrors();

    try {
      const paq = (window as unknown as { _paq?: unknown[][] })._paq;
      if (!paq) {
        setError("root.mtmError", { type: "mtmError", message: "MTM error" });
        return;
      }

      // Track star rating
      if (data.rating > 0) {
        paq.push(["trackEvent", "Feedback", "Star rating", data.rating]);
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
      if (data.comment && data.comment.trim().length > 0) {
        paq.push(["trackEvent", "Feedback", "Comment", data.comment.trim()]);
      }

      onSubmitSuccessAction?.();
    } catch {
      setError("root.mtmError", { type: "mtmError", message: "MTM error" });
    }
  }

  if (isSubmitSuccessful) {
    return (
      <div
        className="rounded-lg border border-digg-green-25 bg-digg-green-10 p-6 text-center"
        aria-live="polite"
      >
        <p className="text-xl font-semibold text-digg-green-100">
          {t("success.title")}
        </p>
        <p className="mt-2 text-digg-green-100">{t("success.body")}</p>
      </div>
    );
  }

  return (
    <div>
      <FormProvider {...methods}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          <StarRating />

          <RadioGroup
            label={t("registerQuestion.label")}
            name="registerAnswer"
            options={ANSWER_OPTIONS.map((o) => ({
              value: o,
              label: t(`registerQuestion.options.${o}`),
            }))}
          />

          <RadioGroup
            label={t("guidance.label")}
            name="guidanceAnswer"
            options={ANSWER_OPTIONS.map((o) => ({
              value: o,
              label: t(`guidance.options.${o}`),
            }))}
          />

          <RadioGroup
            label={t("developMore.label")}
            name="developMoreAnswer"
            options={ANSWER_OPTIONS.map((o) => ({
              value: o,
              label: t(`developMore.options.${o}`),
            }))}
          />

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
          {errors.root?.mtmError && (
            <p className="text-sm text-digg-error-text" role="alert">
              {t("error")}
            </p>
          )}

          {/* Submit */}
          <Button type="submit" disabled={isSubmitting}>
            {t("submit")}
          </Button>
        </form>
      </FormProvider>
    </div>
  );
}
