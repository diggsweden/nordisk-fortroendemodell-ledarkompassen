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
import type { ResolvedFieldConfig } from '@/lib/schemas/types';

import { FieldWrapper, getAriaProps, useFieldIds } from './shared';

type WrappedSelectProps = {
  config: ResolvedFieldConfig;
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

  return (
    <FieldWrapper config={config} ids={ids} error={error}>
      <Select value={field.value} onValueChange={field.onChange}>
        <SelectTrigger
          id={ids.inputId}
          {...ariaProps}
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
    </FieldWrapper>
  );
}
