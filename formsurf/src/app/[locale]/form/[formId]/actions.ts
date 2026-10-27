"use server";

/**
 * Server Actions for form submission and analysis.
 */

import { Cause, Effect } from "effect";
import { revalidateTag } from "next/cache";
import { headers } from "next/headers";
import { getKnowledgeCollection } from "@/forms/types";
import type { ActionState } from "@/hooks/use-hook-form-action-state";
import { redirect } from "@/i18n/navigation";
import { ANALYSIS_CACHE_PROFILE } from "@/lib/cache-profiles";
import { NotFoundError, type SchemaError } from "@/lib/effect/errors";
import { runEffect } from "@/lib/effect/runtime";
import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";
import { FormService } from "@/lib/effect/services/FormService";
import { GuardrailsService } from "@/lib/effect/services/GuardrailsService";
import { getFormIdForHost } from "@/lib/form-hosts";
import { maskPiiDeep, totalMasked } from "@/lib/privacy/pii-masking";
import { localeErrorMap, validateFormData } from "./validate-form-data";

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

    const formService = yield* FormService;
    const form = yield* formService.getById(formId, locale);
    yield* Effect.log("[submitAndAnalyze] form loaded");

    const errorMap = yield* localeErrorMap(locale, formId);
    const validated = yield* validateFormData(formData, form, errorMap);
    yield* Effect.log(
      `[submitAndAnalyze] schema validated keys=${String(Object.keys(validated).length)}`,
    );

    // Everything below (prompt, retrieval queries, stored report) works on the
    // masked answers; personal identifiers never reach Mistral or Valkey.
    const { value: data, counts: masked } = maskPiiDeep(validated);
    if (totalMasked(masked) > 0) {
      yield* Effect.log("[submitAndAnalyze] masked personal identifiers", {
        ...masked,
      });
    }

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

    const submission = yield* formService.buildAnalysisSubmission(
      form,
      data,
      locale,
    );
    yield* Effect.log(
      `[submitAndAnalyze] prompt built chars=${String(submission.prompt.length)} sections=${String(submission.sections.length)}`,
    );

    yield* Effect.log("[submitAndAnalyze] entering analyze pipeline");
    const { report, sources } = yield* form.analysisConfiguration.analyze({
      formData: data as Record<string, import("@/forms/types").FieldValue>,
      prompt: submission.prompt,
      submission,
      locale,
      knowledgeCollection: getKnowledgeCollection(formId),
    });
    yield* Effect.log(
      `[submitAndAnalyze] analyze complete sources=${String(sources.length)}`,
    );

    const analysisStorage = yield* AnalysisStorageService;
    const uuid = yield* analysisStorage.store({
      formId,
      report,
      sources: [...sources],
    });
    yield* Effect.log(`[submitAndAnalyze] stored uuid=${uuid}`);

    revalidateTag(`analysis-${uuid}`, ANALYSIS_CACHE_PROFILE);
    return { uuid, locale };
  }).pipe(
    Effect.tapCause((cause) =>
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

  const outcome = await runEffect(program);

  if ("analysisError" in outcome || "errors" in outcome) {
    return outcome;
  }

  // On the form's own subdomain the results URL stays bare and the proxy
  // rewrites it into the form; elsewhere (development) it carries the form.
  const onFormHost = getFormIdForHost((await headers()).get("host")) === formId;

  return redirect({
    href: onFormHost
      ? { pathname: "/results/[uuid]", params: { uuid: outcome.uuid } }
      : {
          pathname: "/form/[formId]/results/[uuid]",
          params: { formId, uuid: outcome.uuid },
        },
    locale: outcome.locale,
  }) as never;
}
