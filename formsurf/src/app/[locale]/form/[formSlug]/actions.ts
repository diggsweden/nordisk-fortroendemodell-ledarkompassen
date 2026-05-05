"use server";

/**
 * Server Actions for form submission and analysis.
 */

import { Cause, Effect } from "effect";
import { revalidateTag } from "next/cache";
import type { z } from "zod";
import { type Form, getKnowledgeCollection } from "@/forms/types";
import type { ActionState } from "@/hooks/use-hook-form-action-state";
import { redirect } from "@/i18n/routing";
import { ANALYSIS_CACHE_PROFILE } from "@/lib/cache-profiles";
import { NotFoundError, SchemaError } from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";
import { FormService } from "@/lib/effect/services/FormService";
import { GuardrailsService } from "@/lib/effect/services/GuardrailsService";
import { getSchemaFieldMeta } from "@/lib/schemas";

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

// =============================================================================
// Analysis Action
// =============================================================================

/**
 * Error state for form submission with analysis.
 *
 * On success, the action redirects - it never returns.
 * This type only represents error states, hence success is always false.
 */
export type FormSubmitError = {
  success: false;
  errors?: Record<string, string[] | undefined>; // Validation errors (per-field)
  analysisError?: string; // AI generation error (form-level)
};

/**
 * Validate form data against the schema within the Effect context.
 */
const validateFormData = (
  formData: FormData,
  form: Form,
): Effect.Effect<Record<string, unknown>, SchemaError> =>
  Effect.gen(function* () {
    const input = formDataToSchemaInput(
      formData,
      form.schema as z.ZodObject<z.ZodRawShape>,
    );

    const result = form.schema.safeParse(input);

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

/**
 * Convert SchemaError issues to field errors format.
 */
function schemaErrorToFieldErrors(
  error: SchemaError,
): Record<string, string[] | undefined> {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues ?? []) {
    const field = issue.path || "_form";
    if (!fieldErrors[field]) {
      fieldErrors[field] = [];
    }
    fieldErrors[field].push(issue.message);
  }

  return fieldErrors;
}

/**
 * Effect program for form validation and analysis.
 *
 * Uses FormService, AIService, and AnalysisStorageService.
 */
const analyzeFormProgram = (
  formId: string,
  locale: string,
  formData: FormData,
) =>
  Effect.gen(function* () {
    yield* Effect.log(
      `[submitAndAnalyze] start formId=${formId} locale=${locale} fields=${String(Array.from(formData.keys()).length)}`,
    );

    const form = yield* FormService.getById(formId, locale);
    yield* Effect.log("[submitAndAnalyze] form loaded");

    const data = yield* validateFormData(formData, form);
    yield* Effect.log(
      `[submitAndAnalyze] schema validated keys=${String(Object.keys(data).length)}`,
    );

    // Validate for injection patterns before passing to AI
    const guardrails = yield* GuardrailsService;
    yield* guardrails.validateFormData(data);
    yield* Effect.log("[submitAndAnalyze] guardrails passed");

    if (!form.analysisConfiguration) {
      return yield* new NotFoundError({
        resource: "AnalysisConfiguration",
        id: formId,
      });
    }

    const prompt = yield* FormService.buildAnalysisPrompt(form, data, locale);
    yield* Effect.log(
      `[submitAndAnalyze] prompt built chars=${String(prompt.length)}`,
    );

    yield* Effect.log("[submitAndAnalyze] entering analyze pipeline");
    const { report, sources } = yield* form.analysisConfiguration.analyze({
      formData: data as Record<string, import("@/forms/types").FieldValue>,
      prompt,
      locale,
      knowledgeCollection: getKnowledgeCollection(formId),
    });
    yield* Effect.log(
      `[submitAndAnalyze] analyze complete sources=${String(sources.length)}`,
    );

    const uuid = yield* AnalysisStorageService.store({
      formId,
      report,
      sources: [...sources],
    });
    yield* Effect.log(`[submitAndAnalyze] stored uuid=${uuid}`);

    revalidateTag(`analysis-${uuid}`, ANALYSIS_CACHE_PROFILE);
    return { uuid, locale };
  }).pipe(
    Effect.tapErrorCause((cause) =>
      Effect.logError("[submitAndAnalyze] pipeline failed", {
        formId,
        locale,
        cause: Cause.pretty(cause),
      }),
    ),
  );

/**
 * Submit form data for validation and AI analysis.
 *
 * On success: stores analysis result and redirects to results page.
 * On failure: returns error state to display on form.
 *
 * @param formId - The form identifier
 * @param locale - Current locale for redirect path
 * @param prevState - Previous action state (for useActionState)
 * @param formData - The FormData from form submission
 * @returns Error state (success redirects, never returns)
 */
export async function submitAndAnalyze(
  formId: string,
  locale: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<FormSubmitError> {
  const program = analyzeFormProgram(formId, locale, formData).pipe(
    Effect.catchTags({
      SchemaError: (e) =>
        Effect.logWarning("[submitAndAnalyze] SchemaError", {
          formId,
          schema: e.schema,
          message: e.message,
          issues: e.issues,
        }).pipe(
          Effect.as({
            success: false as const,
            errors: schemaErrorToFieldErrors(e),
          }),
        ),
      AIError: (e) =>
        Effect.logError("[submitAndAnalyze] AIError -> ANALYSIS_ERROR", {
          formId,
          provider: e.provider,
          retryable: e.retryable,
          message: e.message,
          cause: String(e.cause),
        }).pipe(
          Effect.as({
            success: false as const,
            analysisError: "ANALYSIS_ERROR" as const,
          }),
        ),
      ChromaConnectionError: (e) =>
        Effect.logError(
          "[submitAndAnalyze] ChromaConnectionError -> ANALYSIS_ERROR",
          {
            formId,
            url: e.url,
            cause: String(e.cause),
          },
        ).pipe(
          Effect.as({
            success: false as const,
            analysisError: "ANALYSIS_ERROR" as const,
          }),
        ),
      ChromaQueryError: (e) =>
        Effect.logError(
          "[submitAndAnalyze] ChromaQueryError -> ANALYSIS_ERROR",
          {
            formId,
            collection: e.collection,
            query: e.query,
            cause: String(e.cause),
          },
        ).pipe(
          Effect.as({
            success: false as const,
            analysisError: "ANALYSIS_ERROR" as const,
          }),
        ),
      CitationValidationError: (e) =>
        Effect.logError(
          "[submitAndAnalyze] CitationValidationError -> ANALYSIS_ERROR",
          {
            formId,
            message: e.message,
            invalidIndexes: e.invalidIndexes,
          },
        ).pipe(
          Effect.as({
            success: false as const,
            analysisError: "ANALYSIS_ERROR" as const,
          }),
        ),
      GuardrailError: (e) =>
        Effect.logWarning(
          "[submitAndAnalyze] GuardrailError -> GUARDRAIL_ERROR",
          {
            formId,
            type: e.type,
            guardrail: e.guardrail,
            category: e.category,
            message: e.message,
          },
        ).pipe(
          Effect.as({
            success: false as const,
            analysisError: "GUARDRAIL_ERROR" as const,
          }),
        ),
      ValidationError: (e) =>
        Effect.logError(
          "[submitAndAnalyze] ValidationError -> VALIDATION_ERROR",
          {
            formId,
            field: e.field,
            message: e.message,
          },
        ).pipe(
          Effect.as({
            success: false as const,
            analysisError: "VALIDATION_ERROR" as const,
          }),
        ),
      NotFoundError: (e) =>
        Effect.logError("[submitAndAnalyze] NotFoundError -> NOT_FOUND_ERROR", {
          formId,
          resource: e.resource,
          id: e.id,
        }).pipe(
          Effect.as({
            success: false as const,
            analysisError: "NOT_FOUND_ERROR" as const,
          }),
        ),
      StorageError: (e) =>
        Effect.logError("[submitAndAnalyze] StorageError -> STORAGE_ERROR", {
          formId,
          operation: e.operation,
          key: e.key,
          message: e.message,
          cause: String(e.cause),
        }).pipe(
          Effect.as({
            success: false as const,
            analysisError: "STORAGE_ERROR" as const,
          }),
        ),
    }),
  );

  const outcome = await appRuntime.runPromise(program);

  if ("analysisError" in outcome || "errors" in outcome) {
    return outcome;
  }

  return redirect({
    href: {
      pathname: "/results/[uuid]",
      params: { uuid: outcome.uuid },
    },
    locale: outcome.locale,
  }) as never;
}
