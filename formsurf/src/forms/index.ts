/**
 * Form registry and exports.
 *
 * Each form is a self-contained module with its own schema,
 * configuration, and colocated translations.
 */

import type { Form } from './types';
import { registrationForm } from './registration';

// Re-export types
export type { Form, Messages, FormData, FormFieldState, FormFieldStates } from './types';
export type { AIConfiguration, AIToolConfiguration, FieldValue } from './types';

// Re-export forms
export { registrationForm } from './registration';
export { registrationSchema, type RegistrationFormData } from './registration';

/**
 * Registry of all available forms, keyed by form ID.
 */
const formRegistry = new Map<string, Form>([
  [registrationForm.id, registrationForm],
]);

/**
 * Get a form by its ID.
 *
 * @param formId - The unique form identifier
 * @returns The form definition or undefined if not found
 *
 * @example
 * ```typescript
 * const form = getFormById('user-registration');
 * if (form) {
 *   const messages = await form.getMessages('en');
 * }
 * ```
 */
export function getFormById(formId: string): Form | undefined {
  return formRegistry.get(formId);
}

/**
 * Get all registered form IDs.
 */
export function getFormIds(): string[] {
  return Array.from(formRegistry.keys());
}
