/**
 * Submission-driven per-principle query planner for the Human-Centric
 * Compass (HCG) self-assessment.
 *
 * Pure function: turns form answers into two retrieval queries per HCG
 * principle (a principle-focused one and a submission-driven one, fused by
 * RRF under the same tag) plus one framework-background query. No
 * `server-only` import — must stay importable and unit-testable outside the
 * Next.js runtime.
 */
import type { z } from "zod";
import type { FieldValue } from "@/forms/types";
import type { ResearchQuery } from "@/lib/effect/services/analysis-types";
import { getSchemaFieldMeta } from "@/lib/schemas/types";
import messages from "./messages/en.json";
import { hcgSelfAssessmentSchema } from "./schema";

const MAX_QUERY_CHARS = 600;
const SKIPPED_VALUES = new Set(["dont-know", "not-relevant"]);
const CONTEXT_TAG = "sections.context";

export const BACKGROUND_TAG = "background";

const BACKGROUND_SEED =
  "Human-centric compass Nordic DigiGov OECD human-centred administrative services EU digital rights declaration";

const PROMPT_KEYS = [
  "prompt-1",
  "prompt-2",
  "prompt-3",
  "prompt-4",
  "prompt-5",
  "prompt-6",
  "prompt-7",
  "prompt-8",
] as const;

export const HCG_PRINCIPLES: ReadonlyArray<{
  tag: string;
  number: number;
  title: string;
}> = PROMPT_KEYS.map((key, index) => ({
  tag: `sections.${key}`,
  number: index + 1,
  title: messages.sections[key],
}));

/**
 * Groups field names by their registered `sectionKey`, in schema
 * declaration order.
 *
 * The HCC schema only tags a section's *first* field with `sectionKey`
 * (used to place the UI section heading — see `form-content.tsx`); it does
 * not tag every field in the section, so `getSectionFieldMap()` (also in
 * `@/lib/schemas/types`) returns a single field per section here. This
 * replicates the ordering rule the UI itself relies on instead: a new
 * `sectionKey` starts a new group, and every subsequent untagged field
 * belongs to that group.
 *
 * Invariants (throw on violation — these are schema-definition bugs, same
 * convention as `buildWizardPages` in `@/lib/form-wizard`):
 * - the first field in declaration order must carry a `sectionKey`
 * - a `sectionKey` value must not be reused on a later, non-contiguous
 *   field (that would silently discard the fields already collected under
 *   it when the group is restarted)
 */
export function groupFieldsBySection(
  schema: z.ZodObject<z.ZodRawShape>,
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  let currentTag: string | undefined;

  for (const [name, meta] of getSchemaFieldMeta(schema)) {
    if (meta.sectionKey) {
      if (meta.sectionKey in result) {
        throw new Error(
          `groupFieldsBySection: sectionKey "${meta.sectionKey}" is registered on more than one field group — already started earlier in schema declaration order, re-encountered at field "${name}". Each section must be tagged exactly once, on its first field.`,
        );
      }
      currentTag = meta.sectionKey;
      result[currentTag] = [];
    }

    if (currentTag === undefined) {
      throw new Error(
        `groupFieldsBySection: field "${name}" has no sectionKey and precedes the first sectionKey-tagged field, so it cannot be assigned to any section.`,
      );
    }

    result[currentTag].push(name);
  }

  return result;
}

/**
 * Section → field-names map for the HCC schema, computed once at module
 * scope (avoids recomputing `groupFieldsBySection` on every `planQueries`
 * call). Exported for downstream consumers (e.g. Task 9's eval suite) that
 * need the full per-principle field lists without duplicating the grouping
 * rule above.
 */
const HCG_SECTION_FIELDS: Readonly<Record<string, readonly string[]>> =
  groupFieldsBySection(hcgSelfAssessmentSchema);

export function getHcgSectionFields(): Readonly<
  Record<string, readonly string[]>
> {
  return HCG_SECTION_FIELDS;
}

/** Joins a field's non-empty, non-"skip" answers into one string. */
function collectAnswers(
  formData: Record<string, FieldValue>,
  fields: readonly string[],
): string {
  const values: string[] = [];

  for (const field of fields) {
    const value = formData[field];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value === "string" && SKIPPED_VALUES.has(value)) continue;
    values.push(Array.isArray(value) ? value.join(", ") : String(value));
  }

  return values.join(", ");
}

function truncate(text: string): string {
  return text.length > MAX_QUERY_CHARS ? text.slice(0, MAX_QUERY_CHARS) : text;
}

export function planQueries(
  formData: Record<string, FieldValue>,
): ResearchQuery[] {
  const fieldsBySection = getHcgSectionFields();

  // Two queries per principle, fused by RRF inside `research()`, because one
  // composite query drowns the topical signal: with the description and the
  // terse radio answers in the same string, every candidate slot went to the
  // corpus's largest documents and the small Digdir foresight files never
  // entered the pool. Split, the short submission query reaches them while
  // the description-bearing query keeps the framework register covered
  // (measured 2026-08-13).
  const principleQueries: ResearchQuery[] = HCG_PRINCIPLES.flatMap(
    ({ tag, title, number }) => {
      const description =
        messages.sections.descriptions[PROMPT_KEYS[number - 1]];
      const answers = collectAnswers(formData, fieldsBySection[tag] ?? []);
      return [
        { text: truncate(`${title}. ${description}`), tag },
        { text: truncate(`${title}. Submission: ${answers}`), tag },
      ];
    },
  );

  const contextAnswers = collectAnswers(
    formData,
    fieldsBySection[CONTEXT_TAG] ?? [],
  );
  const backgroundText = truncate(
    `${BACKGROUND_SEED}. Submission: ${contextAnswers}`,
  );

  return [...principleQueries, { text: backgroundText, tag: BACKGROUND_TAG }];
}
