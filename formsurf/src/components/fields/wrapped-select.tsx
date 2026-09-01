"use client";

/**
 * WrappedSelect - Select dropdown component.
 * Uses FieldWrapper for consistent structure and useFieldState for AI integration.
 *
 * Uses useController for controlled value binding (shadcn Select requires this).
 */

import { useTranslations } from "next-intl";
import { useController, useFormContext } from "react-hook-form";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFieldIds } from "@/hooks/use-field-ids";
import { useFieldState } from "@/hooks/use-field-state";
import type { ResolvedSelectConfig } from "@/lib/schemas/types";
import { FieldWrapper, getAriaProps } from "./shared/field-wrapper";

type WrappedSelectProps = {
  config: ResolvedSelectConfig;
};

export function WrappedSelect({ config }: WrappedSelectProps) {
  const t = useTranslations("forms");
  const {
    error,
    isHighlighted,
    editSuggestion,
    confirmEditSuggestion,
    rejectEditSuggestion,
  } = useFieldState(config.id);

  // useController for controlled component - scoped re-renders
  const { control } = useFormContext();
  const { field } = useController({ name: config.id, control });

  const ids = useFieldIds(config.id);
  const hasError = !!error;
  const hasSuggestion = editSuggestion?.status === "pending";
  const ariaProps = getAriaProps(ids, config, hasError, hasSuggestion);

  return (
    <FieldWrapper
      config={config}
      ids={ids}
      error={error}
      isHighlighted={isHighlighted}
      editSuggestion={editSuggestion}
      onAcceptSuggestion={confirmEditSuggestion}
      onRejectSuggestion={rejectEditSuggestion}
      fieldId={config.id}
    >
      <Select
        name={config.id}
        value={(field.value as string | undefined) ?? ""}
        onValueChange={field.onChange}
        required={config.required}
      >
        <SelectTrigger
          id={ids.inputId}
          {...ariaProps}
          className={hasError ? "border-destructive" : ""}
          ref={field.ref}
          onBlur={field.onBlur}
        >
          <SelectValue
            placeholder={config.placeholder || t("selectPlaceholder")}
          />
        </SelectTrigger>
        <SelectContent>
          {config.options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldWrapper>
  );
}
