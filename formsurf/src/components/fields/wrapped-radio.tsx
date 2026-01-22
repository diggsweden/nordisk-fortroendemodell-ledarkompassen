'use client';

/**
 * WrappedRadio - Radio button group component.
 * Uses FieldWrapper with 'fieldset' variant for proper accessibility.
 */

import { useFormContext, useController } from 'react-hook-form';

import { Label } from '@/components/ui/label';
import type { ResolvedRadioConfig } from '@/lib/schemas/types';

import { FieldWrapper } from './shared/field-wrapper';
import { useFieldIds } from '@/hooks/use-field-ids';

type WrappedRadioProps = {
  config: ResolvedRadioConfig;
};

export function WrappedRadio({ config }: WrappedRadioProps) {
  const { control } = useFormContext();

  const {
    field,
    fieldState: { error },
  } = useController({
    name: config.name,
    control,
  });

  const ids = useFieldIds(config.name);
  const hasError = !!error;

  return (
    <FieldWrapper config={config} ids={ids} error={error} variant="fieldset">
      <div className="space-y-2" role="radiogroup" aria-invalid={hasError}>
        {config.options.map((option) => {
          const optionId = `${ids.inputId}-${option.value}`;
          return (
            <div key={option.value} className="flex items-center gap-3">
              <input
                type="radio"
                id={optionId}
                name={config.name}
                value={option.value}
                checked={field.value === option.value}
                onChange={() => {
                  field.onChange(option.value);
                }}
                required={config.required}
                className="h-4 w-4 border-zinc-300 text-zinc-900 focus:ring-zinc-900 dark:border-zinc-600 dark:text-zinc-100 dark:focus:ring-zinc-100"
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
