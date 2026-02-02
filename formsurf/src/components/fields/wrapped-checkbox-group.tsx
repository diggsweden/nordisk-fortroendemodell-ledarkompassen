"use client";

/**
 * WrappedCheckboxGroup - Checkbox group component for multi-select fields.
 * Uses FieldWrapper with 'fieldset' variant and useFieldState for AI integration.
 *
 * Uses useController for array value binding since multiple options can be selected.
 * Supports optionsColumns for multi-column option layout.
 */

import { useController, useFormContext } from "react-hook-form";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useFieldIds } from "@/hooks/use-field-ids";
import { useFieldState } from "@/hooks/use-field-state";
import type { ResolvedCheckboxGroupConfig } from "@/lib/schemas/types";
import { FieldWrapper } from "./shared/field-wrapper";

type WrappedCheckboxGroupProps = {
  config: ResolvedCheckboxGroupConfig;
};

export function WrappedCheckboxGroup({ config }: WrappedCheckboxGroupProps) {
  const {
    error,
    isHighlighted,
    editSuggestion,
    confirmEditSuggestion,
    rejectEditSuggestion,
  } = useFieldState(config.name);

  // useController for controlled array value binding
  const { control } = useFormContext();
  const { field } = useController({
    name: config.name,
    control,
    defaultValue: [],
  });

  const ids = useFieldIds(config.name);
  const hasError = !!error;

  // Current selected values (ensure it's always an array)
  const selectedValues: string[] = Array.isArray(field.value)
    ? field.value
    : [];

  // Toggle a value in the array
  const handleToggle = (value: string, checked: boolean) => {
    if (checked) {
      field.onChange([...selectedValues, value]);
    } else {
      field.onChange(selectedValues.filter((v) => v !== value));
    }
  };

  return (
    <FieldWrapper
      config={config}
      ids={ids}
      error={error}
      variant="fieldset"
      isHighlighted={isHighlighted}
      editSuggestion={editSuggestion}
      onAcceptSuggestion={confirmEditSuggestion}
      onRejectSuggestion={rejectEditSuggestion}
    >
      <div
        className={cn(
          "space-y-2",
          config.optionsColumns === 2 &&
            "grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 space-y-0",
          config.optionsColumns === 3 &&
            "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-2 space-y-0"
        )}
        role="group"
        aria-invalid={hasError}
      >
        {config.options.map((option) => {
          const optionId = `${ids.inputId}-${option.value}`;
          const isChecked = selectedValues.includes(option.value);
          return (
            <div key={option.value} className="flex items-center gap-3">
              {/* Mirror selection into native inputs so FormData includes checkbox-group values. */}
              {isChecked ? (
                <input type="hidden" name={config.name} value={option.value} />
              ) : null}
              <Checkbox
                id={optionId}
                checked={isChecked}
                onCheckedChange={(checked) =>
                  handleToggle(option.value, checked === true)
                }
                onBlur={field.onBlur}
                className={hasError ? "border-destructive" : ""}
              />
              <Label htmlFor={optionId} className="cursor-pointer font-normal">
                {option.label}
              </Label>
            </div>
          );
        })}
      </div>
    </FieldWrapper>
  );
}
