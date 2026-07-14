/**
 * Form field metadata types using discriminated unions
 * for type-safe input configurations.
 */

import { z } from "zod";

// =============================================================================
// Conditional visibility
// =============================================================================

export type ConditionOperator =
  | "equals"
  | "notEquals"
  | "contains"
  | "isEmpty"
  | "isNotEmpty";

export type FieldCondition = {
  dependsOn: string;
  operator: ConditionOperator;
  value?: unknown;
};

// =============================================================================
// Layout types
// =============================================================================

/**
 * Grid column positioning for fields in a 2-column layout.
 * - "full": Spans both columns (default)
 * - "half": Takes one column (side-by-side with another half field)
 * - "start": First column only
 * - "end": Second column only
 */
export type GridColumn = "full" | "half" | "start" | "end";

/**
 * Number of columns for displaying options in radio/checkbox groups.
 * Responsive: collapses to 1 column on small screens.
 */
export type OptionsColumns = 1 | 2 | 3;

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
  /** Grid column positioning for form layout */
  gridColumn?: GridColumn;
  /** Section header key - displays a section title before this field */
  sectionKey?: string;
  /** Section description key - displays an info tooltip next to the section header */
  sectionDescriptionKey?: string;
};

// =============================================================================
// Input-specific metadata (discriminated union)
// =============================================================================

export type SelectOption = {
  value: string;
  labelKey: string;
  /** When true, selecting this option clears all others (e.g., "Not applicable") */
  exclusive?: boolean;
};

type TextInputMeta = BaseFieldMeta & {
  inputType:
    | "text"
    | "email"
    | "password"
    | "tel"
    | "url"
    | "number"
    | "textarea";
};

type SelectInputMeta = BaseFieldMeta & {
  inputType: "select";
  options: SelectOption[];
};

type RadioInputMeta = BaseFieldMeta & {
  inputType: "radio";
  options: SelectOption[];
  /** Number of columns for displaying options */
  optionsColumns?: OptionsColumns;
};

type CheckboxInputMeta = BaseFieldMeta & {
  inputType: "checkbox";
};

type CheckboxGroupInputMeta = BaseFieldMeta & {
  inputType: "checkbox-group";
  options: SelectOption[];
  /** Number of columns for displaying options */
  optionsColumns?: OptionsColumns;
};

/**
 * Discriminated union of all field metadata types.
 * - Text-like inputs: no options allowed
 * - Select/Radio/CheckboxGroup: options required
 * - Checkbox: no options allowed
 */
export type FieldMeta =
  | TextInputMeta
  | SelectInputMeta
  | RadioInputMeta
  | CheckboxInputMeta
  | CheckboxGroupInputMeta;

export type InputType = FieldMeta["inputType"];

// =============================================================================
// Resolved metadata (translation keys resolved to strings)
// =============================================================================

/**
 * Option with resolved label (translation key resolved to string).
 */
export type ResolvedSelectOption = {
  value: string;
  label: string;
  /** When true, selecting this option clears all others (e.g., "Not applicable") */
  exclusive?: boolean;
};

/**
 * Base resolved metadata - translation keys replaced with resolved strings.
 */
type BaseResolvedFieldMeta = {
  label: string;
  description?: string;
  placeholder?: string;
  aiHint?: string;
  /** Raw section key (translation key) — used for wizard page grouping */
  sectionKey?: string;
  dependencies?: string[];
  condition?: FieldCondition;
  /** Grid column positioning for form layout */
  gridColumn?: GridColumn;
  /** Section header - displays a section title before this field */
  section?: string;
  /** Section description - displays an info tooltip next to the section header */
  sectionDescription?: string;
};

/**
 * Resolved text input metadata (text, email, password, etc.)
 * Includes HTML5 validation attributes extracted from Zod schema.
 */
export type ResolvedTextInputMeta = BaseResolvedFieldMeta & {
  inputType:
    | "text"
    | "email"
    | "password"
    | "tel"
    | "url"
    | "number"
    | "textarea";
  /** HTML minlength attribute - extracted from z.string().min() */
  minLength?: number;
  /** HTML maxlength attribute - extracted from z.string().max() */
  maxLength?: number;
  /** HTML pattern attribute - for regex validation */
  pattern?: string;
};

/**
 * Resolved select input metadata with options.
 */
export type ResolvedSelectInputMeta = BaseResolvedFieldMeta & {
  inputType: "select";
  options: ResolvedSelectOption[];
};

/**
 * Resolved radio input metadata with options.
 */
export type ResolvedRadioInputMeta = BaseResolvedFieldMeta & {
  inputType: "radio";
  options: ResolvedSelectOption[];
  /** Number of columns for displaying options */
  optionsColumns?: OptionsColumns;
};

/**
 * Resolved checkbox input metadata.
 */
export type ResolvedCheckboxInputMeta = BaseResolvedFieldMeta & {
  inputType: "checkbox";
};

/**
 * Resolved checkbox group input metadata with options.
 */
export type ResolvedCheckboxGroupInputMeta = BaseResolvedFieldMeta & {
  inputType: "checkbox-group";
  options: ResolvedSelectOption[];
  /** Number of columns for displaying options */
  optionsColumns?: OptionsColumns;
};

/**
 * Resolved field metadata - same discriminated union as FieldMeta,
 * but with translation keys resolved to actual strings.
 */
export type ResolvedFieldMeta =
  | ResolvedTextInputMeta
  | ResolvedSelectInputMeta
  | ResolvedRadioInputMeta
  | ResolvedCheckboxInputMeta
  | ResolvedCheckboxGroupInputMeta;

/**
 * Complete resolved field configuration including id and required status
 * derived from schema introspection. This is serializable and can be passed
 * from Server to Client Components.
 *
 * Note: `id` corresponds to the HTML input name attribute / React Hook Form field name.
 * Named `id` (rather than `name`) to help AI understand this is an identifier,
 * not a display value.
 */
export type ResolvedFieldConfig = ResolvedFieldMeta & {
  id: string;
  required: boolean;
};

// =============================================================================
// Specific resolved config types for wrapped components
// =============================================================================

/**
 * Resolved config for text-based inputs (text, email, password, etc.)
 * Use this type in WrappedText component props.
 */
export type ResolvedTextConfig = ResolvedTextInputMeta & {
  id: string;
  required: boolean;
};

/**
 * Resolved config for select inputs with options.
 * Use this type in WrappedSelect component props.
 */
export type ResolvedSelectConfig = ResolvedSelectInputMeta & {
  id: string;
  required: boolean;
};

/**
 * Resolved config for radio inputs with options.
 * Use this type in WrappedRadio component props.
 */
export type ResolvedRadioConfig = ResolvedRadioInputMeta & {
  id: string;
  required: boolean;
};

/**
 * Resolved config for checkbox inputs.
 * Use this type in WrappedCheckbox component props.
 */
export type ResolvedCheckboxConfig = ResolvedCheckboxInputMeta & {
  id: string;
  required: boolean;
};

/**
 * Resolved config for checkbox group inputs with options.
 * Use this type in WrappedCheckboxGroup component props.
 */
export type ResolvedCheckboxGroupConfig = ResolvedCheckboxGroupInputMeta & {
  id: string;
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
  schema: z.ZodObject<z.ZodRawShape>,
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

/**
 * Group field names by their registered `sectionKey`.
 *
 * Single source of truth for section membership — used by wizard page
 * derivation and by form-level cross-field validation (e.g. hcg's
 * all-or-nothing rule), replacing hand-maintained section→field maps.
 * Fields without a `sectionKey` are omitted.
 */
export function getSectionFieldMap(
  schema: z.ZodObject<z.ZodRawShape>,
): Record<string, string[]> {
  const result: Record<string, string[]> = {};

  for (const [name, meta] of getSchemaFieldMeta(schema)) {
    if (!meta.sectionKey) continue;
    if (!result[meta.sectionKey]) {
      result[meta.sectionKey] = [];
    }
    result[meta.sectionKey].push(name);
  }

  return result;
}
