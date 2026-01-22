'use client';

/**
 * WrappedCheckbox - Checkbox input component.
 * Uses FieldWrapper with 'inline' variant for label-beside-input layout.
 */

import { useFormContext, useController } from 'react-hook-form';

import { Checkbox } from '@/components/ui/checkbox';
import type { ResolvedCheckboxConfig } from '@/lib/schemas/types';

import { FieldWrapper, getAriaProps } from './shared/field-wrapper';
import { useFieldIds } from '@/hooks/use-field-ids';

type WrappedCheckboxProps = {
  config: ResolvedCheckboxConfig;
};

export function WrappedCheckbox({ config }: WrappedCheckboxProps) {
  const { control } = useFormContext();

  const {
    field,
    fieldState: { error },
  } = useController({
    name: config.name,
    control,
    defaultValue: false,
  });

  const ids = useFieldIds(config.name);
  const hasError = !!error;
  const ariaProps = getAriaProps(ids, config, hasError);

  return (
    <FieldWrapper config={config} ids={ids} error={error} variant="inline">
      <Checkbox
        id={ids.inputId}
        checked={!!field.value}
        onCheckedChange={field.onChange}
        required={config.required}
        name={config.name}
        {...ariaProps}
        className={hasError ? 'border-destructive' : ''}
      />
    </FieldWrapper>
  );
}
