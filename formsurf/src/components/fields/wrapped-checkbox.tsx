"use client";

/**
 * WrappedCheckbox - Checkbox input component.
 * Uses FieldWrapper with 'inline' variant and useFieldState for AI integration.
 *
 * Uses useController for controlled checked binding (shadcn Checkbox requires this).
 */

import { useController, useFormContext } from "react-hook-form";

import { Checkbox } from "@/components/ui/checkbox";
import { useFieldIds } from "@/hooks/use-field-ids";
import { useFieldState } from "@/hooks/use-field-state";
import type { ResolvedCheckboxConfig } from "@/lib/schemas/types";
import { FieldWrapper, getAriaProps } from "./shared/field-wrapper";

type WrappedCheckboxProps = {
  config: ResolvedCheckboxConfig;
};

export function WrappedCheckbox({ config }: WrappedCheckboxProps) {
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
      variant="inline"
      isHighlighted={isHighlighted}
      editSuggestion={editSuggestion}
      onAcceptSuggestion={confirmEditSuggestion}
      onRejectSuggestion={rejectEditSuggestion}
      fieldId={config.id}
    >
      {/* Radix Checkbox doesn't submit via native FormData; mirror value in a hidden input. */}
      <input
        type="hidden"
        name={config.id}
        value={field.value ? "true" : "false"}
      />
      <Checkbox
        id={ids.inputId}
        ref={field.ref}
        checked={!!field.value}
        onCheckedChange={field.onChange}
        onBlur={field.onBlur}
        required={config.required}
        name={config.id}
        {...ariaProps}
        className={hasError ? "border-destructive" : ""}
      />
    </FieldWrapper>
  );
}
