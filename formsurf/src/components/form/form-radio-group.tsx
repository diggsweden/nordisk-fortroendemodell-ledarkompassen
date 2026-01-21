'use client';

/**
 * FormRadioGroup - Radio button group component.
 * Connects to React Hook Form and displays validation errors.
 */

import { useFormContext, useController } from 'react-hook-form';
import { useId } from 'react';

import { Label } from '@/components/ui/label';
import type { ResolvedFieldConfig } from '@/lib/schemas/types';

import { FormError } from './form-error';

type FormRadioGroupProps = {
  config: ResolvedFieldConfig;
};

export function FormRadioGroup({ config }: FormRadioGroupProps) {
  const { control } = useFormContext();

  const {
    field,
    fieldState: { error },
  } = useController({
    name: config.name,
    control,
  });

  const id = useId();
  const groupId = `${config.name}-${id}`;
  const errorId = `${config.name}-error-${id}`;
  const descriptionId = `${config.name}-desc-${id}`;

  const hasError = !!error;

  const describedBy = [
    config.description ? descriptionId : null,
    hasError ? errorId : null,
  ]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <fieldset className="space-y-3" aria-describedby={describedBy}>
      <legend className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
        {config.label}
        {config.required && (
          <span className="text-red-500 ml-1" aria-hidden="true">
            *
          </span>
        )}
      </legend>

      {config.description && (
        <p id={descriptionId} className="text-sm text-zinc-500 dark:text-zinc-400">
          {config.description}
        </p>
      )}

      <div className="space-y-2" role="radiogroup" aria-invalid={hasError}>
        {config.options?.map(option => {
          const optionId = `${groupId}-${option.value}`;
          return (
            <div key={option.value} className="flex items-center gap-3">
              <input
                type="radio"
                id={optionId}
                name={config.name}
                value={option.value}
                checked={field.value === option.value}
                onChange={() => field.onChange(option.value)}
                className="h-4 w-4 border-zinc-300 text-zinc-900 focus:ring-zinc-900 dark:border-zinc-600 dark:text-zinc-100 dark:focus:ring-zinc-100"
              />
              <Label htmlFor={optionId} className="cursor-pointer font-normal">
                {option.label}
              </Label>
            </div>
          );
        })}
      </div>

      {hasError && (
        <FormError id={errorId} message={error.message as string} />
      )}
    </fieldset>
  );
}
