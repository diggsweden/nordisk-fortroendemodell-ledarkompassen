'use client';

/**
 * FormSelect - Select dropdown component.
 * Connects to React Hook Form and displays validation errors.
 */

import { useFormContext, useController } from 'react-hook-form';
import { useId } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import type { ResolvedFieldConfig } from '@/lib/schemas/types';

import { FormError } from './form-error';

type FormSelectProps = {
  config: ResolvedFieldConfig;
};

export function FormSelect({ config }: FormSelectProps) {
  const { control } = useFormContext();
  
  const {
    field,
    fieldState: { error },
  } = useController({
    name: config.name,
    control,
  });

  const id = useId();
  const selectId = `${config.name}-${id}`;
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
      <Label htmlFor={selectId}>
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

      <Select
        value={field.value}
        onValueChange={field.onChange}
      >
        <SelectTrigger
          id={selectId}
          aria-invalid={hasError}
          aria-describedby={describedBy}
          aria-required={config.required}
          className={hasError ? 'border-destructive' : ''}
        >
          <SelectValue placeholder={config.placeholder || 'Select an option'} />
        </SelectTrigger>
        <SelectContent>
          {config.options?.map(option => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {hasError && (
        <FormError id={errorId} message={error.message as string} />
      )}
    </div>
  );
}
