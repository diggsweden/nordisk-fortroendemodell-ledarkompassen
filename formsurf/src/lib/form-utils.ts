/**
 * Server-side utilities for preparing form field configurations
 * with pre-resolved translations.
 */

import "server-only";

import { z } from "zod";

import { getFormById } from "@/forms";
import { createFormTranslator } from "@/i18n/translator";
import { buildWizardPages, type WizardPage } from "@/lib/form-wizard";
import { formRegistry, type ResolvedFieldConfig } from "./schemas/types";

// Re-export for convenience
export type { ResolvedFieldConfig } from "./schemas/types";

/**
 * Translator function type - compatible with next-intl's createTranslator return type.
 */
type TranslatorFn = (key: string) => string;

/**
 * Check if a Zod type is optional by unwrapping it.
 */
function isOptionalField(field: z.ZodType): boolean {
  // Check if it's directly optional
  if (field instanceof z.ZodOptional) return true;
  if (field instanceof z.ZodNullable) return true;

  // Check if it has a default
  if (field instanceof z.ZodDefault) return true;

  // Check _def for optional flag (Zod v4 pattern)
  const def = (field as { _def?: { optional?: boolean } })._def;
  if (def?.optional) return true;

  return false;
}

/**
 * Zod check structure for string constraints.
 */
interface ZodStringCheck {
  kind: string;
  value?: number;
  message?: string;
}

/**
 * Extract HTML5 validation constraints from a Zod string schema.
 * Looks at the internal checks array to find min/max constraints.
 */
function extractStringConstraints(field: z.ZodType): {
  minLength?: number;
  maxLength?: number;
} {
  // Unwrap optional/default wrappers to get the inner type
  let innerField: z.ZodType = field;
  if (field instanceof z.ZodOptional || field instanceof z.ZodDefault) {
    const def = field as unknown as { _def: { innerType: z.ZodType } };
    innerField = def._def.innerType;
  }

  // Check if it's a string type with checks
  const def = innerField as unknown as {
    _def?: {
      checks?: ZodStringCheck[];
    };
  };

  const checks = def._def?.checks;
  if (!checks || !Array.isArray(checks)) {
    return {};
  }

  const result: { minLength?: number; maxLength?: number } = {};

  for (const check of checks) {
    if (check.kind === "min" && typeof check.value === "number") {
      result.minLength = check.value;
    }
    if (check.kind === "max" && typeof check.value === "number") {
      result.maxLength = check.value;
    }
  }

  return result;
}

/**
 * Build field configurations from a schema with a translator.
 * Internal helper - use prepareFieldConfigs for the public API.
 */
function buildFieldConfigs(
  schema: z.ZodObject<z.ZodRawShape>,
  t: TranslatorFn,
): ResolvedFieldConfig[] {
  const configs: ResolvedFieldConfig[] = [];

  for (const [name, field] of Object.entries(schema.shape)) {
    const meta = formRegistry.get(field as z.ZodType);

    if (!meta) {
      console.warn(`No metadata found for field: ${name}`);
      continue;
    }

    // Base resolved fields common to all types
    const baseConfig = {
      id: name,
      label: t(meta.labelKey),
      required: !isOptionalField(field as z.ZodType),
      aiHint: meta.aiHint,
      description: meta.descriptionKey ? t(meta.descriptionKey) : undefined,
      placeholder: meta.placeholderKey ? t(meta.placeholderKey) : undefined,
      condition: meta.condition,
      dependencies: meta.dependencies,
      gridColumn: meta.gridColumn,
      sectionKey: meta.sectionKey,
      section: meta.sectionKey ? t(meta.sectionKey) : undefined,
      sectionDescription: meta.sectionDescriptionKey
        ? t(meta.sectionDescriptionKey)
        : undefined,
    };

    // Build config based on input type (preserves discriminated union)
    let config: ResolvedFieldConfig;

    if (meta.inputType === "select") {
      config = {
        ...baseConfig,
        inputType: meta.inputType,
        options: meta.options.map((opt) => ({
          value: opt.value,
          label: t(opt.labelKey),
          exclusive: opt.exclusive,
        })),
      };
    } else if (
      meta.inputType === "radio" ||
      meta.inputType === "checkbox-group"
    ) {
      config = {
        ...baseConfig,
        inputType: meta.inputType,
        options: meta.options.map((opt) => ({
          value: opt.value,
          label: t(opt.labelKey),
          exclusive: opt.exclusive,
        })),
        optionsColumns: meta.optionsColumns,
      };
    } else if (meta.inputType === "checkbox") {
      config = {
        ...baseConfig,
        inputType: meta.inputType,
      };
    } else {
      // Text-like inputs - extract HTML5 validation constraints
      const constraints = extractStringConstraints(field as z.ZodType);
      config = {
        ...baseConfig,
        inputType: meta.inputType,
        ...constraints,
      };
    }

    configs.push(config);
  }

  return configs;
}

/**
 * Prepare field configurations for a form with all translations resolved.
 *
 * This function runs on the server and resolves all translation keys
 * so that client components receive plain strings.
 *
 * @param formId - The form identifier
 * @param locale - The locale code (e.g., 'en', 'sv')
 * @returns Promise of resolved field configurations
 * @throws Error if form not found or doesn't support the locale
 *
 * @example
 * ```typescript
 * // In a Server Component
 * const fieldConfigs = await prepareFieldConfigs('user-registration', 'en');
 *
 * return <FormClient fieldConfigs={fieldConfigs} />;
 * ```
 */
export async function prepareFieldConfigs(
  formId: string,
  locale: string,
): Promise<ResolvedFieldConfig[]> {
  const form = getFormById(formId, locale);
  if (!form) {
    throw new Error(
      `Form "${formId}" not found or does not support locale "${locale}"`,
    );
  }

  const t = await createFormTranslator(locale, formId);
  return buildFieldConfigs(form.schema, t);
}

/**
 * Build resolved wizard pages for a form, or null when the form does not
 * define sections (single-page form).
 *
 * Server-side only companion to prepareFieldConfigs — resolves section
 * titles/descriptions through the form's translator. The result is
 * serializable and safe to pass to Client Components.
 */
export async function prepareWizardPages(
  formId: string,
  locale: string,
): Promise<WizardPage[] | null> {
  const form = getFormById(formId, locale);
  if (!form) {
    throw new Error(
      `Form "${formId}" not found or does not support locale "${locale}"`,
    );
  }
  if (!form.sections || form.sections.length === 0) {
    return null;
  }

  const t = await createFormTranslator(locale, formId);
  const fieldConfigs = buildFieldConfigs(form.schema, t);

  return buildWizardPages({
    fields: fieldConfigs.map((c) => ({ id: c.id, sectionKey: c.sectionKey })),
    sections: form.sections,
    pages: form.pages,
    t,
  });
}

/**
 * Get a single resolved field config by id.
 */
export function getResolvedFieldConfig(
  fieldConfigs: ResolvedFieldConfig[],
  id: string,
): ResolvedFieldConfig | undefined {
  return fieldConfigs.find((config) => config.id === id);
}
