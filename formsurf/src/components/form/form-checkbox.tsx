'use client';

/**
 * FormCheckbox - Checkbox input component.
 * Connects to React Hook Form and displays validation errors.
 */

import { useFormContext, useController } from 'react-hook-form';
import { useId } from 'react';

import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { ResolvedFieldConfig } from '@/lib/schemas/types';

import { FormError } from './form-error';

type FormCheckboxProps = {
  config: ResolvedFieldConfig;
};

export function FormCheckbox({ config }: FormCheckboxProps) {
  const { control } = useFormContext();

  const {
    field,
    fieldState: { error },
  } = useController({
    name: config.name,
    control,
    defaultValue: false,
  });

  const id = useId();
  const checkboxId = `${config.name}-${id}`;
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
    <div className="space-y-2">
      <div className="flex items-start gap-3">
        <Checkbox
          id={checkboxId}
          checked={field.value}
          onCheckedChange={field.onChange}
          aria-invalid={hasError}
          aria-describedby={describedBy}
          aria-required={config.required}
          className={hasError ? 'border-destructive' : ''}
        />
        <div className="space-y-1">
          <Label htmlFor={checkboxId} className="cursor-pointer">
            {config.label}
            {config.required && (
              <span className="text-red-500 ml-1" aria-hidden="true">
                *
              </span>
            )}
          </Label>

          {config.description && (
            <p id={descriptionId} className="text-sm text-zinc-500 dark:text-zinc-400">
              {config.description}
            </p>
          )}
        </div>
      </div>

      {hasError && (
        <FormError id={errorId} message={error.message as string} />
      )}
    </div>
  );
}
