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

export type {
  InputType,
  SelectOption,
  ConditionOperator,
  FieldCondition,
  FieldMeta,
  ResolvedSelectOption,
  ResolvedFieldMeta,
  ResolvedFieldConfig,
} from './types';

export { formRegistry, getFieldMeta, getSchemaFieldMeta } from './types';

export type { TranslationFunction, ValidationMessageKey } from './validation';

export {
  getValidationMessageKey,
  createI18nErrorMap,
  formatValidationErrors,
} from './validation';

export {
  evaluateCondition,
  getVisibleFields,
  isFieldVisible,
  getDependentFields,
  createConditionalSchema,
} from './conditional';
