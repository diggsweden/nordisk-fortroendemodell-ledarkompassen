import "server-only";

/**
 * Server-side form validation with locale-aware error messages.
 *
 * Extracted from the "use server" actions module so it can be unit-tested
 * directly ("use server" allows only async function exports, which rules out
 * exporting these Effect programs from there). Requires no services
 * (R = never) — tests run it with Effect.runPromise, no layers.
 */

import { Effect } from "effect";
import type { z } from "zod";

import type { Form } from "@/forms/types";
import { createFormTranslator } from "@/i18n/translator";
import { SchemaError } from "@/lib/effect/errors";
import { getSchemaFieldMeta } from "@/lib/schemas";
import { createI18nErrorMap } from "@/lib/schemas/validation";

/**
 * Convert a submitted FormData into a plain object aligned with the form schema.
 *
 * Important:
 * - `Object.fromEntries(formData)` drops repeated keys (checkbox groups).
 * - Checkbox groups must always be arrays, even for 0/1 selections.
 */
export function formDataToSchemaInput(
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
 * Build the locale-aware zod error map for a form, so server-side validation
 * messages come from the same forms.validation catalog as the client
 * resolver. Translator loading is best-effort: on failure the parse falls
 * back to zod's default (English) messages rather than failing the submit.
 */
export const localeErrorMap = (locale: string, formId: string) =>
  Effect.tryPromise(() =>
    createFormTranslator(locale, formId).then(createI18nErrorMap),
  ).pipe(
    Effect.tapError((e) =>
      Effect.logWarning("[submitAndAnalyze] error-map fallback to defaults", {
        formId,
        locale,
        cause: String(e.cause),
      }),
    ),
    Effect.orElseSucceed(() => undefined),
  );

/**
 * Validate form data against the schema within the Effect context.
 */
export const validateFormData = (
  formData: FormData,
  form: Form,
  errorMap?: ReturnType<typeof createI18nErrorMap>,
): Effect.Effect<Record<string, unknown>, SchemaError> =>
  Effect.gen(function* () {
    const input = formDataToSchemaInput(
      formData,
      form.schema as z.ZodObject<z.ZodRawShape>,
    );

    const result = form.schema.safeParse(input, { error: errorMap });

    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));

      return yield* new SchemaError({
        schema: form.id,
        message: "Validation failed",
        issues,
      });
    }

    return result.data as Record<string, unknown>;
  });
