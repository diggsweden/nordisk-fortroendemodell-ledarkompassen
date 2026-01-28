'use client';

/**
 * WrappedText - Text-based input component (text, email, password, etc.)
 * Uses FieldWrapper for consistent structure and useFieldState for AI integration.
 */

import { Input } from '@/components/ui/input';
import type { ResolvedTextConfig } from '@/lib/schemas/types';

import { FieldWrapper, getAriaProps } from './shared/field-wrapper';
import { useFieldIds } from '@/hooks/use-field-ids';
import { useFieldState } from '@/hooks/use-field-state';

type WrappedTextProps = {
  config: ResolvedTextConfig;
};

export function WrappedText({ config }: WrappedTextProps) {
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
  const hasSuggestion = editSuggestion?.status === 'pending';
  const ariaProps = getAriaProps(ids, config, hasError, hasSuggestion);

  const inputType = config.inputType === 'textarea' ? 'text' : config.inputType;

  // HTML5 validation attributes
  const validationAttrs = {
    required: config.required,
    minLength: config.minLength,
    maxLength: config.maxLength,
  };

  return (
    <FieldWrapper
      config={config}
      ids={ids}
      error={error}
      isHighlighted={isHighlighted}
      editSuggestion={editSuggestion}
      onAcceptSuggestion={confirmEditSuggestion}
      onRejectSuggestion={rejectEditSuggestion}
    >
      {config.inputType === 'textarea' ? (
        <textarea
          id={ids.inputId}
          {...register(config.name)}
          placeholder={config.placeholder}
          {...ariaProps}
          {...validationAttrs}
          className="border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 flex min-h-[80px] w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        />
      ) : (
        <Input
          id={ids.inputId}
          type={inputType}
          {...register(config.name)}
          placeholder={config.placeholder}
          {...ariaProps}
          {...validationAttrs}
        />
      )}
    </FieldWrapper>
  );
}
