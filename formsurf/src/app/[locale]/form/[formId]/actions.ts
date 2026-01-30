"use server";

/**
 * Server Actions for form submission.
 */

import { flattenError } from "zod";
import { getFormById } from "@/forms";
import { validateStringsForInjection } from "@/lib/ai/guardrails";

export type FormSubmitResult = {
  success: boolean;
  errors?: Record<string, string[] | undefined>;
  message?: string;
};

/**
 * Deserialize form data from FormData string values.
 * Converts 'true'/'false' strings back to booleans.
 * Handles checkbox 'on' value.
 */
function deserializeFormData(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    if (value === "true" || value === "on") {
      result[key] = true;
    } else if (value === "false") {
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
 * @param prevState - Previous action state (for useActionState)
 * @param formData - The FormData from form submission
 * @returns Result indicating success or validation errors
 */
export async function submitForm(
  formId: string,
  _prevState: FormSubmitResult,
  formData: FormData,
): Promise<FormSubmitResult> {
  const form = getFormById(formId);

  if (!form) {
    return {
      success: false,
      message: "Form not found",
    };
  }

  // Convert FormData to object and deserialize string values
  const rawData = Object.fromEntries(formData);
  const data = deserializeFormData(rawData);

  // Server-side validation using the Zod schema
  const result = form.schema.safeParse(data);

  if (!result.success) {
    // Transform Zod errors to a simple format
    const { fieldErrors } = flattenError(result.error);

    return {
      success: false,
      errors: fieldErrors,
      message: "Validation failed",
    };
  }

  // Check for injection patterns in validated data
  const injectionCheck = validateStringsForInjection(
    result.data as Record<string, unknown>,
  );
  if (!injectionCheck.valid) {
    return {
      success: false,
      errors: { [injectionCheck.field]: ["Invalid content detected"] },
      message: "Security validation failed",
    };
  }

  await new Promise((resolve) => setTimeout(resolve, 1000));

  // TODO: Process the validated data (save to database, send email, etc.)
  console.log("Form submitted successfully:", {
    formId,
    data: result.data,
  });

  return {
    success: true,
    message: "Form submitted successfully",
  };
}
