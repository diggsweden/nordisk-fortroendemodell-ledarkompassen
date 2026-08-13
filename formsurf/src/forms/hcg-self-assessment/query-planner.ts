/**
 * Submission-driven per-principle query planner for the Human-Centric
 * Compass (HCG) self-assessment.
 *
 * Pure function: turns form answers into one retrieval query per HCG
 * principle plus one framework-background query. No `server-only` import —
 * must stay importable and unit-testable outside the Next.js runtime.
 */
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
 * This schema only tags a section's *first* field with `sectionKey` (used
 * to place the UI section heading — see `form-content.tsx`); it does not
 * tag every field in the section, so `getSectionFieldMap()` (also in
 * `@/lib/schemas/types`) returns a single field per section here. This
 * replicates the ordering rule the UI itself relies on instead: a new
 * `sectionKey` starts a new group, and every subsequent untagged field
 * belongs to that group.
 */
function groupFieldsBySection(): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  let currentTag: string | undefined;

  for (const [name, meta] of getSchemaFieldMeta(hcgSelfAssessmentSchema)) {
    if (meta.sectionKey) {
      currentTag = meta.sectionKey;
      result[currentTag] = [];
    }
    if (currentTag) {
      result[currentTag].push(name);
    }
  }

  return result;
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
  const fieldsBySection = groupFieldsBySection();

  const principleQueries: ResearchQuery[] = HCG_PRINCIPLES.map(
    ({ tag, title, number }) => {
      const description =
        messages.sections.descriptions[PROMPT_KEYS[number - 1]];
      const answers = collectAnswers(formData, fieldsBySection[tag] ?? []);
      const text = truncate(`${title}. ${description}. Submission: ${answers}`);
      return { text, tag };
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
