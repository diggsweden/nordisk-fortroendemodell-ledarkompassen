import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareFieldConfigs } from "@/lib/form-utils";
import type { InputType, ResolvedFieldConfig } from "@/lib/schemas/types";
import { FORM_IDS } from "./form-ids";
import { getFormById } from "./index";

/**
 * The asterisk has to tell the truth.
 *
 * `required` on a resolved field config is derived from the schema's
 * OPTIONALITY (`!isOptionalField`, form-utils.ts) — "must this key be present
 * in the parsed object?". Every consumer spends it on a different question:
 * the `*` in RequiredMark, `aria-required`, and the native `required`
 * attribute all mean "must the user answer this?".
 *
 * Those two questions coincide for most shapes and diverge for some — a
 * `z.array(z.string())` demands its key but accepts `[]`, so the field is
 * non-optional (asterisk shown) while an unanswered question parses clean.
 *
 * This asserts the coincidence for every field of every registered form, in
 * both directions:
 * - required ⟹ no representation of "unanswered" may parse
 * - not required ⟹ an absent answer must parse
 *
 * Generic on purpose: it takes the forms as they are and reports whatever
 * violates, so a new form or a changed field type is checked without being
 * enumerated here.
 */

/**
 * How an unanswered field arrives at the schema, per input type.
 *
 * More than one per type because a control has several ways of being empty:
 * an untouched select submits `undefined`, one reset through the UI submits
 * the empty-string sentinel, and a checkbox group submits `[]`. A required
 * field must reject all of them — accepting any one is a way for an
 * unanswered question to pass.
 */
const UNANSWERED: Record<InputType, unknown[]> = {
  text: [undefined, ""],
  email: [undefined, ""],
  password: [undefined, ""],
  tel: [undefined, ""],
  url: [undefined, ""],
  number: [undefined, ""],
  textarea: [undefined, ""],
  select: [undefined, ""],
  radio: [undefined, ""],
  checkbox: [undefined, false],
  "checkbox-group": [undefined, []],
};

/**
 * The field-level schemas, keyed by field id.
 *
 * Typed as `z.ZodType` rather than through `ZodRawShape`, whose values are
 * the internal `$ZodType` and carry no `safeParse`.
 */
function shapeOf(formId: string): Record<string, z.ZodType> {
  const form = getFormById(formId, "en");
  if (!form) throw new Error(`Form "${formId}" is not registered`);
  const { shape } = form.schema as z.ZodObject<z.ZodRawShape>;
  if (!shape) throw new Error(`Form "${formId}" has no object shape`);
  return shape as unknown as Record<string, z.ZodType>;
}

function describeValue(value: unknown) {
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return "[]";
  return JSON.stringify(value);
}

/** Values of this field's input type that count as "not answered". */
function unansweredValues(config: ResolvedFieldConfig) {
  const values = UNANSWERED[config.inputType];
  if (!values) {
    // Loud rather than skipped: a new input type must declare how it looks
    // when empty, or this invariant would silently stop covering it.
    throw new Error(
      `No unanswered representation declared for inputType "${config.inputType}" (field "${config.id}")`,
    );
  }
  return values;
}

describe.each(FORM_IDS)("%s required-field invariant", (formId) => {
  it("rejects every unanswered value on fields it marks required", async () => {
    const configs = await prepareFieldConfigs(formId, "en");
    const shape = shapeOf(formId);

    const accepted = configs
      .filter((config) => config.required)
      .flatMap((config) =>
        unansweredValues(config)
          .filter((value) => shape[config.id].safeParse(value).success)
          .map(
            (value) =>
              `${config.id} (${config.inputType}) is marked required but accepts ${describeValue(value)}`,
          ),
      );

    expect(accepted).toEqual([]);
  });

  it("accepts an absent answer on fields it marks optional", async () => {
    const configs = await prepareFieldConfigs(formId, "en");
    const shape = shapeOf(formId);

    // The other direction: a field rendered without an asterisk must
    // actually be skippable. `.nullable()` reads as optional to the
    // derivation while still rejecting `undefined`, for instance.
    const rejected = configs
      .filter((config) => !config.required)
      .filter((config) => !shape[config.id].safeParse(undefined).success)
      .map(
        (config) =>
          `${config.id} (${config.inputType}) is marked optional but rejects undefined`,
      );

    expect(rejected).toEqual([]);
  });
});
