'use client';

/**
 * FormField - Renders the appropriate input component based on field type.
 * Handles conditional visibility based on other field values.
 *
 * Performance: Only subscribes to the specific dependency field needed for
 * conditional visibility, not all form values. Non-conditional fields have
 * no useWatch subscription at all.
 */

import { memo } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { evaluateCondition } from '@/lib/schemas/conditional';
import type { ResolvedFieldConfig } from '@/lib/schemas/types';

import { FormTextInput } from './form-text-input';
import { FormSelect } from './form-select';
import { FormCheckbox } from './form-checkbox';
import { FormRadioGroup } from './form-radio-group';

type FormFieldProps = {
  config: ResolvedFieldConfig;
};

function FormFieldInner({ config }: FormFieldProps) {
  const { control } = useFormContext();

  // Only watch the specific dependency field, if any.
  // When disabled=true, useWatch returns undefined and creates no subscription.
  // Type assertion is safe: when dependsOn is undefined, disabled is true and name isn't used.
  const dependsOn = config.condition?.dependsOn;
  const dependencyValue = useWatch({
    control,
    name: dependsOn as string,
    disabled: !dependsOn,
  });

  // Check if field should be visible
  if (config.condition) {
    const isVisible = evaluateCondition(config.condition, {
      [config.condition.dependsOn]: dependencyValue,
    });
    if (!isVisible) {
      return null;
    }
  }

  // Render appropriate input component based on type
  switch (config.inputType) {
    case 'text':
    case 'email':
    case 'password':
    case 'tel':
    case 'url':
    case 'number':
    case 'textarea':
      return <FormTextInput config={config} />;

    case 'select':
      return <FormSelect config={config} />;

    case 'checkbox':
      return <FormCheckbox config={config} />;

    case 'radio':
      return <FormRadioGroup config={config} />;

    default: {
      // Exhaustive check - this should never be reached if all inputTypes are handled
      const _exhaustive: never = config;
      console.warn(`Unknown input type: ${(_exhaustive as ResolvedFieldConfig).inputType}`);
      return null;
    }
  }
}

/**
 * Memoized FormField to prevent re-renders from parent component.
 * Combined with targeted useWatch, this ensures fields only re-render
 * when their specific dependencies change.
 */
export const FormField = memo(FormFieldInner);
