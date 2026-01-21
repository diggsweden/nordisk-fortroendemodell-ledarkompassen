'use client';

/**
 * FormField - Renders the appropriate input component based on field type.
 * Handles conditional visibility based on other field values.
 */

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

export function FormField({ config }: FormFieldProps) {
  const { control } = useFormContext();
  
  // Watch all form values for conditional visibility
  const formValues = useWatch({ control });

  // Check if field should be visible
  if (config.condition) {
    const isVisible = evaluateCondition(config.condition, formValues as Record<string, unknown>);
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

    default:
      console.warn(`Unknown input type: ${config.inputType}`);
      return null;
  }
}
