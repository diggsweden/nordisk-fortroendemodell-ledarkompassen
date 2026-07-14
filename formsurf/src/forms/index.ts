/**
 * Form registry and exports.
 *
 * Each form is a self-contained module with its own schema,
 * configuration, and colocated translations.
 */

import { aiRiskAssessmentForm } from "./ai-risk-assessment";
import { hcgSelfAssessmentForm } from "./hcg-self-assessment";
import type { Form } from "./types";
import { wizardHcgSelfAssessmentForm } from "./wizard-hcg-self-assessment/form";

/**
 * Registry of all available forms, keyed by form ID.
 */
const formRegistry = new Map<string, Form>([
  [aiRiskAssessmentForm.id, aiRiskAssessmentForm],
  [hcgSelfAssessmentForm.id, hcgSelfAssessmentForm],
  [wizardHcgSelfAssessmentForm.id, wizardHcgSelfAssessmentForm],
]);

/**
 * Get a form by its ID, optionally checking locale support.
 *
 * @param formId - The unique form identifier
 * @param locale - Optional locale to check support for
 * @returns The form definition or undefined if not found (or locale unsupported)
 *
 * @example
 * ```typescript
 * // Get form without locale check
 * const form = getFormById('user-registration');
 *
 * // Get form only if it supports the locale
 * const form = getFormById('user-registration', 'sv');
 * if (!form) {
 *   notFound(); // Form doesn't exist or doesn't support Swedish
 * }
 * ```
 */
export function getFormById(formId: string, locale?: string): Form | undefined {
  const form = formRegistry.get(formId);

  if (!form) {
    return undefined;
  }

  // If locale specified, check if form supports it
  if (locale && !(locale in form.messages)) {
    return undefined;
  }

  return form;
}

/**
 * Get all registered form IDs.
 */
export function getFormIds(): string[] {
  return Array.from(formRegistry.keys());
}

/**
 * Get all registered forms.
 * Used by generateStaticParams to pre-render form pages.
 */
export function getForms(): Form[] {
  return Array.from(formRegistry.values());
}

export function getFormLocales(form: Form): string[] {
  return Object.keys(form.messages);
}
