/**
 * Schema utilities for AI-assisted forms.
 *
 * Uses a custom Zod registry with discriminated union types
 * for type-safe field metadata.
 *
 * @example
 * ```typescript
 * import { z } from 'zod';
 * import { formRegistry } from '@/lib/schemas';
 *
 * const schema = z.object({
 *   email: z.email().register(formRegistry, {
 *     inputType: 'email',
 *     labelKey: 'forms.email.label',
 *   }),
 *   role: z.enum(['admin', 'user']).register(formRegistry, {
 *     inputType: 'select',
 *     labelKey: 'forms.role.label',
 *     options: [
 *       { value: 'admin', labelKey: 'role.admin' },
 *       { value: 'user', labelKey: 'role.user' },
 *     ],
 *   }),
 * });
 *
 * // Type-safe retrieval
 * const meta = formRegistry.get(schema.shape.role);
 * if (meta?.inputType === 'select') {
 *   meta.options; // SelectOption[] - typed!
 * }
 * ```
 */

export {
  createConditionalSchema,
  evaluateCondition,
  getDependentFields,
  getVisibleFields,
  isFieldVisible,
} from "./conditional";
export type {
  ConditionOperator,
  FieldCondition,
  FieldMeta,
  InputType,
  ResolvedFieldConfig,
  ResolvedFieldMeta,
  ResolvedSelectOption,
  SelectOption,
} from "./types";
export { formRegistry, getFieldMeta, getSchemaFieldMeta } from "./types";
export type { TranslationFunction, ValidationMessageKey } from "./validation";
export {
  createI18nErrorMap,
  formatValidationErrors,
  getValidationMessageKey,
} from "./validation";
