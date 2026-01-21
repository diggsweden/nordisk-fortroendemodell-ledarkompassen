/**
 * Form field metadata types using discriminated unions
 * for type-safe input configurations.
 */

import { z } from 'zod';

// =============================================================================
// Conditional visibility
// =============================================================================

export type ConditionOperator =
  | 'equals'
  | 'notEquals'
  | 'contains'
  | 'isEmpty'
  | 'isNotEmpty';

export type FieldCondition = {
  dependsOn: string;
  operator: ConditionOperator;
  value?: unknown;
};

// =============================================================================
// Base metadata (shared by all input types)
// =============================================================================

type BaseFieldMeta = {
  labelKey: string;
  descriptionKey?: string;
  placeholderKey?: string;
  aiHint?: string;
  dependencies?: string[];
  condition?: FieldCondition;
};

// =============================================================================
// Input-specific metadata (discriminated union)
// =============================================================================

export type SelectOption = {
  value: string;
  labelKey: string;
};

type TextInputMeta = BaseFieldMeta & {
  inputType: 'text' | 'email' | 'password' | 'tel' | 'url' | 'number' | 'textarea';
};

type SelectInputMeta = BaseFieldMeta & {
  inputType: 'select';
  options: SelectOption[];
};

type RadioInputMeta = BaseFieldMeta & {
  inputType: 'radio';
  options: SelectOption[];
};

type CheckboxInputMeta = BaseFieldMeta & {
  inputType: 'checkbox';
};

/**
 * Discriminated union of all field metadata types.
 * - Text-like inputs: no options allowed
 * - Select/Radio: options required
 * - Checkbox: no options allowed
 */
export type FieldMeta =
  | TextInputMeta
  | SelectInputMeta
  | RadioInputMeta
  | CheckboxInputMeta;

export type InputType = FieldMeta['inputType'];

// =============================================================================
// Resolved metadata (translation keys resolved to strings)
// =============================================================================

/**
 * Option with resolved label (translation key resolved to string).
 */
export type ResolvedSelectOption = {
  value: string;
  label: string;
};

/**
 * Base resolved metadata - translation keys replaced with resolved strings.
 */
type BaseResolvedFieldMeta = {
  label: string;
  description?: string;
  placeholder?: string;
  aiHint?: string;
  dependencies?: string[];
  condition?: FieldCondition;
};

type ResolvedTextInputMeta = BaseResolvedFieldMeta & {
  inputType: 'text' | 'email' | 'password' | 'tel' | 'url' | 'number' | 'textarea';
};

type ResolvedSelectInputMeta = BaseResolvedFieldMeta & {
  inputType: 'select';
  options: ResolvedSelectOption[];
};

type ResolvedRadioInputMeta = BaseResolvedFieldMeta & {
  inputType: 'radio';
  options: ResolvedSelectOption[];
};

type ResolvedCheckboxInputMeta = BaseResolvedFieldMeta & {
  inputType: 'checkbox';
};

/**
 * Resolved field metadata - same discriminated union as FieldMeta,
 * but with translation keys resolved to actual strings.
 */
export type ResolvedFieldMeta =
  | ResolvedTextInputMeta
  | ResolvedSelectInputMeta
  | ResolvedRadioInputMeta
  | ResolvedCheckboxInputMeta;

/**
 * Complete resolved field configuration including name and required status
 * derived from schema introspection. This is serializable and can be passed
 * from Server to Client Components.
 */
export type ResolvedFieldConfig = ResolvedFieldMeta & {
  name: string;
  required: boolean;
};

// =============================================================================
// Form registry
// =============================================================================

/**
 * Custom registry for form field metadata with proper type safety.
 *
 * Use with .register() instead of .meta() for validated metadata:
 * @example
 * ```typescript
 * import { formRegistry } from '@/lib/schemas';
 *
 * const schema = z.object({
 *   email: z.email().register(formRegistry, {
 *     inputType: 'email', // required
 *     labelKey: 'forms.email.label', // required
 *   }),
 *   role: z.enum(['admin', 'user']).register(formRegistry, {
 *     inputType: 'select',
 *     labelKey: 'forms.role.label',
 *     options: [ // required for select
 *       { value: 'admin', labelKey: 'forms.role.admin' },
 *       { value: 'user', labelKey: 'forms.role.user' },
 *     ],
 *   }),
 * });
 * ```
 */
export const formRegistry = z.registry<FieldMeta>();

/**
 * Get typed field metadata from the registry.
 */
export function getFieldMeta(field: z.ZodType): FieldMeta | undefined {
  return formRegistry.get(field);
}

/**
 * Get all field metadata from a schema.
 */
export function getSchemaFieldMeta(
  schema: z.ZodObject<z.ZodRawShape>
): Map<string, FieldMeta> {
  const result = new Map<string, FieldMeta>();

  for (const [name, field] of Object.entries(schema.shape)) {
    const meta = formRegistry.get(field as z.ZodType);
    if (meta) {
      result.set(name, meta);
    }
  }

  return result;
}
