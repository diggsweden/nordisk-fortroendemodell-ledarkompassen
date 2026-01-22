'use client';

/**
 * FieldWrapper - Shared wrapper for form fields.
 * Handles label, description, error display, and aria attributes.
 * Designed to be extended with AI state (isHighlighted, editSuggestion) in M-005.
 */

import type { ReactNode } from 'react';
import type { FieldError, FieldErrorsImpl, Merge } from 'react-hook-form';

import { Label } from '@/components/ui/label';
import type { ResolvedFieldConfig } from '@/lib/schemas/types';

import { FieldError as FieldErrorDisplay } from './field-error';
import type { FieldIds } from '@/hooks/use-field-ids';

/**
 * RHF error type - matches what formState.errors[fieldName] returns.
 * This union handles both simple field errors and nested object/array errors.
 */
type RHFFieldError =
  | FieldError
  | Merge<FieldError, FieldErrorsImpl<Record<string, unknown>>>
  | undefined;

/**
 * Safely extract error message string from RHF error.
 * Handles the union type where message could be string or nested.
 */
function getErrorMessage(error: RHFFieldError): string | undefined {
  if (!error) return undefined;
  // For simple field errors, message is a string
  // For nested errors, we fall back to undefined (shouldn't happen for flat fields)
  return typeof error.message === 'string' ? error.message : undefined;
}

export type FieldWrapperProps = {
  /** Field configuration from schema */
  config: ResolvedFieldConfig;
  /** Generated IDs from useFieldIds */
  ids: FieldIds;
  /** RHF field error - accepts the full union type from formState.errors */
  error?: RHFFieldError;
  /** The input element(s) */
  children: ReactNode;
  /**
   * Layout variant:
   * - 'stacked': Label above input (default for text, select)
   * - 'inline': Label beside input (for checkbox)
   * - 'fieldset': Uses fieldset/legend (for radio groups)
   */
  variant?: 'stacked' | 'inline' | 'fieldset';
};

/**
 * Build aria-describedby from available IDs.
 */
function buildDescribedBy(
  descriptionId: string | undefined,
  errorId: string | undefined,
  hasDescription: boolean,
  hasError: boolean
): string | undefined {
  const parts = [
    hasDescription ? descriptionId : null,
    hasError ? errorId : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : undefined;
}

/**
 * Shared field wrapper component.
 * Provides consistent structure for label, description, and error display.
 */
export function FieldWrapper({
  config,
  ids,
  error,
  children,
  variant = 'stacked',
}: FieldWrapperProps) {
  const hasError = !!error;
  const hasDescription = !!config.description;

  const describedBy = buildDescribedBy(
    ids.descriptionId,
    ids.errorId,
    hasDescription,
    hasError
  );

  // Fieldset variant for radio groups
  if (variant === 'fieldset') {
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

        {hasDescription && (
          <p
            id={ids.descriptionId}
            className="text-sm text-zinc-500 dark:text-zinc-400"
          >
            {config.description}
          </p>
        )}

        {children}

        {hasError && (
          <FieldErrorDisplay id={ids.errorId} message={getErrorMessage(error)} />
        )}
      </fieldset>
    );
  }

  // Inline variant for checkboxes
  if (variant === 'inline') {
    return (
      <div className="space-y-2">
        <div className="flex items-start gap-3">
          {children}
          <div className="space-y-1">
            <Label htmlFor={ids.inputId} className="cursor-pointer">
              {config.label}
              {config.required && (
                <span className="text-red-500 ml-1" aria-hidden="true">
                  *
                </span>
              )}
            </Label>

            {hasDescription && (
              <p
                id={ids.descriptionId}
                className="text-sm text-zinc-500 dark:text-zinc-400"
              >
                {config.description}
              </p>
            )}
          </div>
        </div>

        {hasError && (
          <FieldErrorDisplay id={ids.errorId} message={getErrorMessage(error)} />
        )}
      </div>
    );
  }

  // Default stacked variant
  return (
    <div className="space-y-2">
      <Label htmlFor={ids.inputId}>
        {config.label}
        {config.required && (
          <span className="text-red-500 ml-1" aria-hidden="true">
            *
          </span>
        )}
      </Label>

      {hasDescription && (
        <p
          id={ids.descriptionId}
          className="text-sm text-zinc-500 dark:text-zinc-400"
        >
          {config.description}
        </p>
      )}

      {children}

      {hasError && (
        <FieldErrorDisplay id={ids.errorId} message={getErrorMessage(error)} />
      )}
    </div>
  );
}

/**
 * Helper to get aria props for the input element.
 * Use this in wrapped field components.
 */
export function getAriaProps(
  ids: FieldIds,
  config: ResolvedFieldConfig,
  hasError: boolean
) {
  const hasDescription = !!config.description;
  const describedBy = buildDescribedBy(
    ids.descriptionId,
    ids.errorId,
    hasDescription,
    hasError
  );

  return {
    'aria-invalid': hasError,
    'aria-describedby': describedBy,
    'aria-required': config.required,
  };
}
