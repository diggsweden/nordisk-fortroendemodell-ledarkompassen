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
import { useFieldIds } from "@/hooks/use-field-ids";
import { useFieldState } from "@/hooks/use-field-state";
import type { ResolvedCheckboxGroupConfig } from "@/lib/schemas/types";
import { cn } from "@/lib/utils";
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
  } = useFieldState(config.id);

  // useController for controlled array value binding
  const { control } = useFormContext();
  const { field } = useController({
    name: config.id,
    control,
    defaultValue: [],
  });

  const ids = useFieldIds(config.id);
  const hasError = !!error;

  // Current selected values (ensure it's always an array)
  const selectedValues: string[] = Array.isArray(field.value)
    ? field.value
    : [];

  // Toggle a value in the array, handling exclusive options
  const handleToggle = (value: string, checked: boolean) => {
    if (!checked) {
      // Unchecking - just remove from array
      field.onChange(selectedValues.filter((v) => v !== value));
      return;
    }

    const clickedOption = config.options.find((o) => o.value === value);
    const isExclusive = clickedOption?.exclusive ?? false;

    if (isExclusive) {
      // Exclusive option selected - clear everything else
      field.onChange([value]);
    } else {
      // Regular option - remove any exclusive options, add this one
      const exclusiveValues = new Set(
        config.options.filter((o) => o.exclusive).map((o) => o.value),
      );
      const filtered = selectedValues.filter((v) => !exclusiveValues.has(v));
      field.onChange([...filtered, value]);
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
      fieldId={config.id}
    >
      {/* Layout only — FieldWrapper's fieldset owns the group semantics. */}
      <div
        className={cn(
          "space-y-2",
          config.optionsColumns === 2 &&
            "grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 space-y-0",
          config.optionsColumns === 3 &&
            "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-2 space-y-0",
        )}
      >
        {config.options.map((option, index) => {
          const optionId = `${ids.inputId}-${option.value}`;
          const isChecked = selectedValues.includes(option.value);
          return (
            <div key={option.value} className="flex items-start gap-3">
              {/* Mirror selection into native inputs so FormData includes checkbox-group values. */}
              {isChecked ? (
                <input type="hidden" name={config.id} value={option.value} />
              ) : null}
              <Checkbox
                id={optionId}
                // The group's focus target. RHF focuses a field by calling
                // focus() on the ref it holds, so without this the group is
                // silently unfocusable: a rejected submit or a blocked Next
                // leaves focus on the button the user just pressed, and RHF's
                // walk stops here regardless so no other field gets a turn
                // either. First option rather than the fieldset, matching the
                // GOV.UK Design System — a fieldset is not focusable, and the
                // group's name and error are announced anyway on entering it.
                ref={index === 0 ? field.ref : undefined}
                // Stable selector for e2e: optionId embeds a useId() suffix,
                // and the mirror input above only exists once checked.
                data-value={option.value}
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
