"use client";

/**
 * Info button next to a field label. Opens the AI chat and asks it to
 * explain the question that was clicked.
 */

import { InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useExplainField } from "@/hooks/use-explain-field";

type ExplainFieldButtonProps = {
  fieldId: string;
  label: string;
};

export function ExplainFieldButton({
  fieldId,
  label,
}: ExplainFieldButtonProps) {
  const t = useTranslations("forms.fieldInfo");
  const { requestExplainField } = useExplainField();

  const ariaLabel = t("label", { label });
  const tooltip = t("tooltip");

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={tooltip}
      className="ml-1.5 inline-flex shrink-0 cursor-pointer items-center justify-center align-middle rounded-full text-digg-brown-100 hover:text-brown-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        requestExplainField(fieldId, label);
      }}
    >
      <InfoIcon className="size-4" aria-hidden="true" />
    </button>
  );
}
