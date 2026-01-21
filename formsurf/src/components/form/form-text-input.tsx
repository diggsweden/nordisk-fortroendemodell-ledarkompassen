'use client';

/**
 * FormTextInput - Text-based input component (text, email, password, etc.)
 * Connects to React Hook Form and displays validation errors.
 */

import { useFormContext } from 'react-hook-form';
import { useId } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ResolvedFieldConfig } from '@/lib/schemas/types';

import { FormError } from './form-error';

type FormTextInputProps = {
  config: ResolvedFieldConfig;
};

export function FormTextInput({ config }: FormTextInputProps) {
  const {
    register,
    formState: { errors },
  } = useFormContext();

  const id = useId();
  const inputId = `${config.name}-${id}`;
  const errorId = `${config.name}-error-${id}`;
  const descriptionId = `${config.name}-desc-${id}`;

  const error = errors[config.name];
  const hasError = !!error;

  // Build aria-describedby from description and error
  const describedBy = [
    config.description ? descriptionId : null,
    hasError ? errorId : null,
  ]
    .filter(Boolean)
    .join(' ') || undefined;

  const inputType = config.inputType === 'textarea' ? 'text' : config.inputType;

  return (
    <div className="space-y-2">
      <Label htmlFor={inputId}>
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

      {config.inputType === 'textarea' ? (
        <textarea
          id={inputId}
          {...register(config.name)}
          placeholder={config.placeholder}
          aria-invalid={hasError}
          aria-describedby={describedBy}
          aria-required={config.required}
          className="border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 flex min-h-[80px] w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        />
      ) : (
        <Input
          id={inputId}
          type={inputType}
          {...register(config.name)}
          placeholder={config.placeholder}
          aria-invalid={hasError}
          aria-describedby={describedBy}
          aria-required={config.required}
        />
      )}

      {hasError && (
        <FormError id={errorId} message={error.message as string} />
      )}
    </div>
  );
}
