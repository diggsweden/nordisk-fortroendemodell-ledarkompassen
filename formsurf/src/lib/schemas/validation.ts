/**
 * Locale-aware validation for Zod v4.
 *
 * `createI18nErrorMap(t)` builds a per-parse error map that translates zod
 * issues through the merged next-intl catalog (`forms.validation.*`). Pass it
 * wherever a schema is parsed — `zodResolver(schema, { error: map })` on the
 * client, `schema.safeParse(data, { error: map })` in server actions — so both
 * paths produce identical localized messages.
 *
 * Required-field semantics: an empty required string arrives as `""` from both
 * RHF (client) and FormData (server) and fails `min(1)` with `too_small`, so
 * that exact shape maps to the `required` message rather than a literal
 * "at least 1 characters" length complaint. An empty required checkbox group
 * arrives as `[]` and fails the same way, so a `min(1)` array maps to
 * `required` too. Missing/null inputs map to `required` likewise.
 *
 * @see https://zod.dev/error-customization
 */

import type { z } from "zod";

/**
 * Any translate function: next-intl's `useTranslations()`/`createTranslator()`
 * or a plain `(key, values) => string`. Parameters are typed `never` so that
 * literal-key-typed translators assign without casts (contravariance: every
 * key type is a supertype of `never`); this module owns the single internal
 * widening where it calls the function with runtime-built string keys.
 */
export type TranslationFunction = (key: never, values?: never) => string;

export type ValidationMessageKey = {
  key: string;
  values?: Record<string, unknown>;
};

const PREFIX = "forms.validation";

/**
 * Structural view of the zod v4 raw issue passed to error maps. Only the
 * properties this module discriminates on — avoids coupling to zod's
 * internal issue union types.
 */
interface ZodIssueBase {
  code?: string;
  input?: unknown;
  origin?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
  values?: ReadonlyArray<unknown>;
  expected?: string;
  format?: string;
  keys?: ReadonlyArray<string>;
  message?: string;
  params?: Record<string, unknown>;
}

const required = { key: `${PREFIX}.required` };

function tooSmallKey(issue: ZodIssueBase): ValidationMessageKey {
  const min = Number(issue.minimum);
  switch (issue.origin) {
    case "string":
      // Empty required field — both RHF and FormData deliver "" here.
      return min <= 1
        ? required
        : { key: `${PREFIX}.lengthMin`, values: { min } };
    case "array":
      // Same reasoning as strings: an empty required checkbox group arrives
      // as `[]` and fails min(1), and "at least 1 item" is a length
      // complaint about an unanswered question.
      return min <= 1
        ? required
        : { key: `${PREFIX}.arrayMin`, values: { min } };
    case "date":
      return { key: `${PREFIX}.dateMin`, values: { min } };
    default:
      return { key: `${PREFIX}.numberMin`, values: { min } };
  }
}

function tooBigKey(issue: ZodIssueBase): ValidationMessageKey {
  const max = Number(issue.maximum);
  switch (issue.origin) {
    case "string":
      return { key: `${PREFIX}.lengthMax`, values: { max } };
    case "array":
      return { key: `${PREFIX}.arrayMax`, values: { max } };
    case "date":
      return { key: `${PREFIX}.dateMax`, values: { max } };
    default:
      return { key: `${PREFIX}.numberMax`, values: { max } };
  }
}

function invalidFormatKey(issue: ZodIssueBase): ValidationMessageKey {
  switch (issue.format) {
    case "email":
      return { key: `${PREFIX}.email` };
    case "url":
      return { key: `${PREFIX}.url` };
    case "uuid":
    case "guid":
      return { key: `${PREFIX}.uuid` };
    default:
      return { key: `${PREFIX}.regex` };
  }
}

/**
 * Map a zod v4 issue to a `forms.validation.*` message key.
 *
 * Returns `undefined` when the issue should keep zod's own message (custom
 * issues without an `i18nKey` param).
 */
export function getValidationMessageKey(
  issue: ZodIssueBase,
): ValidationMessageKey | undefined {
  switch (issue.code) {
    case "invalid_type":
      return issue.input == null
        ? required
        : {
            key: `${PREFIX}.invalidType`,
            values: { expected: issue.expected, received: typeof issue.input },
          };

    case "too_small":
      return tooSmallKey(issue);

    case "too_big":
      return tooBigKey(issue);

    case "invalid_value": {
      // Enum/literal. Nothing selected → required; the sole-`true` literal is
      // the required-checkbox pattern, where `false` also means "not answered".
      const values = issue.values ?? [];
      const isRequiredCheckbox = values.length === 1 && values[0] === true;
      if (issue.input == null || isRequiredCheckbox) return required;
      return {
        key: `${PREFIX}.invalidEnum`,
        values: { options: values.map(String).join(", ") },
      };
    }

    case "invalid_format":
      return invalidFormatKey(issue);

    case "unrecognized_keys":
      return {
        key: `${PREFIX}.unrecognizedKeys`,
        values: { keys: (issue.keys ?? []).join(", ") },
      };

    case "invalid_union":
      return { key: `${PREFIX}.invalidUnion` };

    case "custom": {
      // Schemas opt into localization via addIssue params:
      //   ctx.addIssue({ code: "custom", params: { i18nKey, values } })
      const i18nKey = issue.params?.i18nKey;
      if (typeof i18nKey === "string") {
        return {
          key: i18nKey,
          values: issue.params?.values as Record<string, unknown> | undefined,
        };
      }
      return undefined;
    }

    default:
      return { key: `${PREFIX}.invalid` };
  }
}

/**
 * Creates a per-parse zod v4 error map that translates issues via `t`.
 *
 * Returning `undefined` lets zod fall back to its default (English) message —
 * both for custom issues without an `i18nKey` and when the catalog lacks the
 * key (t throws).
 *
 * @example
 * ```typescript
 * schema.safeParse(data, { error: createI18nErrorMap(t) });
 * zodResolver(schema, { error: createI18nErrorMap(t) });
 * ```
 */
export function createI18nErrorMap(t: TranslationFunction) {
  return (issue: ZodIssueBase): string | undefined => {
    const messageKey = getValidationMessageKey(issue);
    if (!messageKey) return undefined;
    try {
      return t(messageKey.key as never, messageKey.values as never);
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
      const messageKey = getValidationMessageKey(issue);
      if (!messageKey) {
        errors[path] = issue.message;
        continue;
      }
      try {
        errors[path] = t(messageKey.key as never, messageKey.values as never);
      } catch {
        errors[path] = issue.message;
      }
    }
  }

  return errors;
}
