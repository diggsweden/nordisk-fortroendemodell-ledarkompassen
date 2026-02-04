"use client";

/**
 * WrappedRadio - Radio button group component.
 * Uses FieldWrapper with 'fieldset' variant and useFieldState for AI integration.
 * Supports optionsColumns for multi-column option layout.
 */

import { Label } from "@/components/ui/label";
import { useFieldIds } from "@/hooks/use-field-ids";
import { useFieldState } from "@/hooks/use-field-state";
import type { ResolvedRadioConfig } from "@/lib/schemas/types";
import { cn } from "@/lib/utils";
import { FieldWrapper } from "./shared/field-wrapper";

type WrappedRadioProps = {
  config: ResolvedRadioConfig;
};

export function WrappedRadio({ config }: WrappedRadioProps) {
  const {
    register,
    error,
    isHighlighted,
    editSuggestion,
    confirmEditSuggestion,
    rejectEditSuggestion,
  } = useFieldState(config.name);

  const ids = useFieldIds(config.name);
  const hasError = !!error;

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
            "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-2 space-y-0",
        )}
        role="radiogroup"
        aria-invalid={hasError}
      >
        {config.options.map((option) => {
          const optionId = `${ids.inputId}-${option.value}`;
          return (
            <div key={option.value} className="flex items-center gap-3">
              <input
                type="radio"
                id={optionId}
                value={option.value}
                {...register(config.name)}
                required={config.required}
                className="h-4 w-4 border-zinc-300 text-brown-800 focus:ring-zinc-900 dark:border-zinc-600 dark:text-zinc-100 dark:focus:ring-zinc-100"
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
