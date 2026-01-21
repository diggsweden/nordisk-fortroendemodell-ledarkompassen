'use server';

/**
 * Server Actions for form submission.
 */

import { getFormById } from '@/forms';
import { flattenError } from 'zod';

export type FormSubmitResult = {
  success: boolean;
  errors?: Record<string, string[] | undefined>;
  message?: string;
};

/**
 * Deserialize form data from FormData string values.
 * Converts 'true'/'false' strings back to booleans.
 */
function deserializeFormData(data: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  
  for (const [key, value] of Object.entries(data)) {
    if (value === 'true') {
      result[key] = true;
    } else if (value === 'false') {
      result[key] = false;
    } else {
      result[key] = value;
    }
  }
  
  return result;
}

/**
 * Submit form data with server-side validation.
 * 
 * @param formId - The form identifier
 * @param data - The form data to submit (values may be strings from FormData)
 * @returns Result indicating success or validation errors
 */
export async function submitForm(
  formId: string,
  data: Record<string, unknown>
): Promise<FormSubmitResult> {
  const form = getFormById(formId);

  if (!form) {
    return {
      success: false,
      message: 'Form not found',
    };
  }

  // Deserialize string values back to proper types
  const deserializedData = deserializeFormData(data);

  // Server-side validation using the Zod schema
  const result = form.schema.safeParse(deserializedData);

  if (!result.success) {
    // Transform Zod errors to a simple format
    const { fieldErrors } = flattenError(result.error);

    return {
      success: false,
      errors: fieldErrors,
      message: 'Validation failed',
    };
  }

  await new Promise((resolve) => setTimeout(resolve, 1000));

  // TODO: Process the validated data (save to database, send email, etc.)
  console.log('Form submitted successfully:', {
    formId,
    data: result.data,
  });

  return {
    success: true,
    message: 'Form submitted successfully',
  };
}
