'use client';

/**
 * WrappedSelect - Select dropdown component.
 * Uses FieldWrapper for consistent structure and shared utilities.
 */

import { useFormContext, useController } from 'react-hook-form';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ResolvedSelectConfig } from '@/lib/schemas/types';

import { FieldWrapper, getAriaProps } from './shared/field-wrapper';
import { useFieldIds } from '@/hooks/use-field-ids';

type WrappedSelectProps = {
  config: ResolvedSelectConfig;
};

export function WrappedSelect({ config }: WrappedSelectProps) {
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
  const ariaProps = getAriaProps(ids, config, hasError);

  // Select values are always strings
  const value = field.value as string | undefined;

  return (
    <FieldWrapper config={config} ids={ids} error={error}>
      <Select name={config.name} value={value} onValueChange={field.onChange} required={config.required}>
        <SelectTrigger
          id={ids.inputId}
          {...ariaProps}
          className={hasError ? 'border-destructive' : ''}
        >
          <SelectValue placeholder={config.placeholder || 'Select an option'} />
        </SelectTrigger>
        <SelectContent>
          {config.options.map(option => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldWrapper>
  );
}
