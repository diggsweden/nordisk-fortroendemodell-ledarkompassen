"use server";

/**
 * Server Actions for form submission and analysis.
 */

import { Effect } from "effect";
import { revalidateTag } from "next/cache";
import { flattenError, type z } from "zod";
import { getFormById } from "@/forms";
import { type Form, getKnowledgeCollection } from "@/forms/types";
import type { ActionState } from "@/hooks/use-hook-form-action-state";
import { redirect } from "@/i18n/routing";
import { ANALYSIS_CACHE_PROFILE } from "@/lib/cache-profiles";
import { SchemaError } from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AIService } from "@/lib/effect/services/AIService";
import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";
import { FormService } from "@/lib/effect/services/FormService";
import { GuardrailsService } from "@/lib/effect/services/GuardrailsService";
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

  // Check for injection patterns in validated data using GuardrailsService
  const guardrailProgram = Effect.gen(function* () {
    const guardrails = yield* GuardrailsService;
    yield* guardrails.validateFormData(result.data as Record<string, unknown>);
  }).pipe(
    Effect.catchTag("GuardrailError", (e) =>
      Effect.succeed({ valid: false as const, message: e.message }),
    ),
    Effect.map(() => ({ valid: true as const })),
  );

  const injectionCheck = await appRuntime.runPromise(guardrailProgram);
  if (!injectionCheck.valid) {
    return {
      success: false,
      errors: { _form: ["Invalid content detected"] },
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
    // Get form (validates it exists and supports locale)
    const form = yield* FormService.getById(formId, locale).pipe(
      Effect.withSpan("analysis.loadForm"),
    );

    // Validate form data against schema
    const data = yield* validateFormData(formData, form).pipe(
      Effect.withSpan("analysis.validateFormData"),
    );

    // Run injection guardrails on validated data
    const guardrails = yield* GuardrailsService;
    yield* guardrails
      .validateFormData(data)
      .pipe(Effect.withSpan("analysis.validateInjection"));

    // Build prompt with translated field labels
    const prompt = yield* FormService.buildAnalysisPrompt(
      form,
      data,
      locale,
    ).pipe(Effect.withSpan("analysis.buildPrompt"));

    // Get AIService instance and generate structured output with sources
    yield* Effect.logInfo(
      "[analyzeFormProgram] Starting AI analysis generation",
    );
    yield* Effect.logInfo("[analyzeFormProgram] Form ID", { formId });
    yield* Effect.logInfo("[analyzeFormProgram] Tools", {
      tools: form.analysisConfiguration.tools,
    });

    const aiService = yield* AIService;
    const { output: report, sources } = yield* aiService
      .generateAnalysisObject({
        schema: form.analysisConfiguration.reportSchema,
        prompt,
        temperature: form.analysisConfiguration.temperature,
        activeTools: form.analysisConfiguration.tools,
        context: {
          knowledgeCollection: getKnowledgeCollection(formId),
          locale,
        },
      })
      .pipe(Effect.withSpan("analysis.generateAnalysisObject"));

    yield* Effect.logInfo("[analyzeFormProgram] Analysis complete");
    yield* Effect.logInfo("[analyzeFormProgram] Sources count", {
      count: sources.length,
    });
    yield* Effect.logInfo("[analyzeFormProgram] Report keys", {
      keys: Object.keys(report as object),
    });

    // Store in Valkey with sources for citation correlation
    yield* Effect.logInfo("[analyzeFormProgram] Storing results...");
    const uuid = yield* AnalysisStorageService.store({
      formId,
      report,
      sources,
    }).pipe(Effect.withSpan("analysis.store"));

    // Invalidate any cached 404 for this UUID (defensive - UUID is fresh but costs nothing)
    revalidateTag(`analysis-${uuid}`, ANALYSIS_CACHE_PROFILE);

    yield* Effect.logInfo("[analyzeFormProgram] Stored with UUID", { uuid });
    return { uuid, locale };
  }).pipe(
    Effect.withSpan("analysis.request"),
    Effect.annotateLogs({ action: "submitAndAnalyze" }),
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
        Effect.succeed({
          success: false as const,
          errors: schemaErrorToFieldErrors(e),
        }),
      AIError: (e) => {
        console.error("[submitAndAnalyze] AIError:", e.message);
        return Effect.succeed({
          success: false as const,
          analysisError: "ANALYSIS_ERROR" as const,
        });
      },
      GuardrailError: (e) => {
        console.error("[submitAndAnalyze] GuardrailError:", e.message);
        return Effect.succeed({
          success: false as const,
          analysisError: "GUARDRAIL_ERROR" as const,
        });
      },
      ValidationError: (e) => {
        console.error("[submitAndAnalyze] ValidationError:", e.message);
        return Effect.succeed({
          success: false as const,
          analysisError: "VALIDATION_ERROR" as const,
        });
      },
      NotFoundError: (e) => {
        console.error("[submitAndAnalyze] NotFoundError:", e.resource, e.id);
        return Effect.succeed({
          success: false as const,
          analysisError: "NOT_FOUND_ERROR" as const,
        });
      },
      StorageError: (e) => {
        console.error("[submitAndAnalyze] StorageError:", e.message);
        return Effect.succeed({
          success: false as const,
          analysisError: "STORAGE_ERROR" as const,
        });
      },
    }),
  );

  console.log("[submitAndAnalyze] Running analysis program...");
  const outcome = await appRuntime.runPromise(program);
  console.log(
    "[submitAndAnalyze] Outcome:",
    JSON.stringify(outcome, null, 2).slice(0, 500),
  );

  // Return error if validation/analysis failed
  if ("analysisError" in outcome || "errors" in outcome) {
    console.log("[submitAndAnalyze] Returning error state");
    return outcome;
  }

  // Success - redirect to results (throws, never returns)
  // Note: revalidateTag is called after storing to clear any cached 404
  console.log(
    "[submitAndAnalyze] Success! Redirecting to results:",
    outcome.uuid,
  );
  return redirect({
    href: {
      pathname: "/results/[uuid]",
      params: { uuid: outcome.uuid },
    },
    locale: outcome.locale,
  }) as never;
}
