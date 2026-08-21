/**
 * RHF sentinel normalization for client-side schema copies.
 *
 * RHF holds an untouched radio group as `null` and an untouched select as
 * `""`; the server parses FormData, where an unanswered field is simply
 * absent (undefined). Client schemas normalize the sentinels to undefined
 * before parsing so both paths produce the same zod issues: optional enums
 * pass as missing, required enums fail as missing — mapping to the
 * "required" message instead of a raw "Invalid option" enum error on `""`.
 *
 * Deliberately covers ONLY radio/select (from registry `inputType` meta):
 * - required strings keep `""` so they fail `.min(1)` with a "too small"
 *   message matching the server (an empty textarea is present as `""` in
 *   FormData, not absent);
 * - checkboxes hold a real `boolean` — `false` is a meaningful answer, not
 *   absence, so it must never be coerced away;
 * - checkbox groups hold a real array — `[]` is valid as-is.
 */

import type { z } from "zod";

import { getSchemaFieldMeta } from "./types";

/**
 * Build a `z.preprocess` step for a form's client schema. Pass the plain
 * object schema whose registry metadata identifies the radio/select fields
 * (for schemas wrapped in `superRefine`, that is the pre-refinement base —
 * `.shape` is unavailable on the ZodEffects wrapper).
 */
export function createEnumSentinelNormalizer(
  schema: z.ZodObject<z.ZodRawShape>,
): (values: unknown) => unknown {
  const enumFields = new Set(
    [...getSchemaFieldMeta(schema)]
      .filter(
        ([, meta]) => meta.inputType === "radio" || meta.inputType === "select",
      )
      .map(([name]) => name),
  );

  return (values: unknown): unknown => {
    if (values === null || typeof values !== "object") return values;
    return Object.fromEntries(
      Object.entries(values as Record<string, unknown>).map(([k, v]) => [
        k,
        enumFields.has(k) && (v === "" || v === null) ? undefined : v,
      ]),
    );
  };
}
