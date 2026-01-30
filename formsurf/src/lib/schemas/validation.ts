/**
 * Locale-aware validation for Zod v4.
 *
 * @see https://zod.dev/error-customization
 */

import type { z } from "zod";

export type TranslationFunction = (
  key: string,
  values?: Record<string, unknown>,
) => string;

export type ValidationMessageKey = {
  key: string;
  values?: Record<string, unknown>;
};

const PREFIX = "forms.validation";

interface ZodIssueBase {
  code: string;
  input?: unknown;
  minimum?: number | bigint;
  maximum?: number | bigint;
  message?: string;
}

export function getValidationMessageKey(
  issue: ZodIssueBase,
): ValidationMessageKey {
  switch (issue.code) {
    case "invalid_type":
      return issue.input === undefined
        ? { key: `${PREFIX}.required` }
        : { key: `${PREFIX}.invalidType` };

    case "too_small":
      return {
        key: `${PREFIX}.lengthMin`,
        values: { min: Number(issue.minimum) },
      };

    case "too_big":
      return {
        key: `${PREFIX}.lengthMax`,
        values: { max: Number(issue.maximum) },
      };

    case "invalid_string":
      return { key: `${PREFIX}.email` };

    case "invalid_enum_value":
      return { key: `${PREFIX}.invalidEnum` };

    case "custom":
      return {
        key: `${PREFIX}.custom`,
        values: { message: issue.message ?? "" },
      };

    default:
      return { key: `${PREFIX}.invalid` };
  }
}

/**
 * Creates an i18n error function for Zod v4.
 *
 * Use with z.config() or per-parse error option:
 * @example
 * ```typescript
 * // Per-parse
 * schema.safeParse(data, { error: createI18nErrorMap(t) });
 * ```
 */
export function createI18nErrorMap(t: TranslationFunction) {
  return (issue: ZodIssueBase): string | undefined => {
    const { key, values } = getValidationMessageKey(issue);
    try {
      return t(key, values);
    } catch {
      return undefined;
    }
  };
}

/**
 * Formats validation errors from a ZodError.
 */
export function formatValidationErrors(
  error: z.ZodError,
  t: TranslationFunction,
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const issue of error.issues) {
    const path = issue.path.map(String).join(".");
    if (!errors[path]) {
      const { key, values } = getValidationMessageKey(issue);
      try {
        errors[path] = t(key, values);
      } catch {
        errors[path] = issue.message;
      }
    }
  }

  return errors;
}
