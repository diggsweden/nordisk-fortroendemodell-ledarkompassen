"use client";

/**
 * WrappedText - Text-based input component (text, email, password, etc.)
 * Uses FieldWrapper for consistent structure and useFieldState for AI integration.
 */

import { Input } from "@/components/ui/input";
import { useFieldIds } from "@/hooks/use-field-ids";
import { useFieldState } from "@/hooks/use-field-state";
import type { ResolvedTextConfig } from "@/lib/schemas/types";
import { Textarea } from "../ui/textarea";
import { FieldWrapper, getAriaProps } from "./shared/field-wrapper";

type WrappedTextProps = {
  config: ResolvedTextConfig;
};

export function WrappedText({ config }: WrappedTextProps) {
  const {
    register,
    error,
    isHighlighted,
    editSuggestion,
    confirmEditSuggestion,
    rejectEditSuggestion,
  } = useFieldState(config.id);

  const ids = useFieldIds(config.id);
  const hasError = !!error;
  const hasSuggestion = editSuggestion?.status === "pending";
  const ariaProps = getAriaProps(ids, config, hasError, hasSuggestion);

  const inputType = config.inputType === "textarea" ? "text" : config.inputType;

  // HTML5 validation attributes
  const validationAttrs = {
    required: config.required,
    minLength: config.minLength,
    maxLength: config.maxLength,
  };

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
      {config.inputType === "textarea" ? (
        <Textarea
          id={ids.inputId}
          {...register(config.id)}
          placeholder={config.placeholder}
          {...ariaProps}
          {...validationAttrs}
        />
      ) : (
        <Input
          id={ids.inputId}
          type={inputType}
          {...register(config.id)}
          placeholder={config.placeholder}
          {...ariaProps}
          {...validationAttrs}
        />
      )}
    </FieldWrapper>
  );
}
