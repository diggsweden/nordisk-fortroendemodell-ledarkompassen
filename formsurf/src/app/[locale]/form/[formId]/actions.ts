"use server";

/**
 * Server Actions for form submission.
 */

import { flattenError, type z } from "zod";
import { getFormById } from "@/forms";
import { validateStringsForInjection } from "@/lib/ai/guardrails";
import { getSchemaFieldMeta } from "@/lib/schemas";

export type FormSubmitResult = {
  success: boolean;
  errors?: Record<string, string[] | undefined>;
  message?: string;
};

/**
 * Convert a submitted FormData into a plain object aligned with the form schema.
 *
 * Important:
 * - `Object.fromEntries(formData)` drops repeated keys (checkbox groups).
 * - Checkbox groups must always be arrays, even for 0/1 selections.
 */
function formDataToSchemaInput(
  formData: FormData,
  schema: z.ZodObject<z.ZodRawShape>,
): Record<string, unknown> {
  const metaByName = getSchemaFieldMeta(schema);
  const result: Record<string, unknown> = {};

  for (const name of Object.keys(schema.shape)) {
    const meta = metaByName.get(name);

    if (meta?.inputType === "checkbox-group") {
      result[name] = formData.getAll(name).map(String);
      continue;
    }

    const value = formData.get(name);
    if (value === null) {
      result[name] = undefined;
      continue;
    }

    // Deserialize common primitive encodings from HTML forms.
    if (value === "true" || value === "on") {
      result[name] = true;
    } else if (value === "false") {
      result[name] = false;
    } else {
      result[name] = value;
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

  // Convert FormData to a schema-aligned object
  const data = formDataToSchemaInput(
    formData,
    form.schema as z.ZodObject<z.ZodRawShape>,
  );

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
