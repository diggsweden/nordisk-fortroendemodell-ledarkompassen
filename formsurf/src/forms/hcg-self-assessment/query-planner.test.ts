import { describe, expect, it } from "vitest";
import { z } from "zod";

import type { FieldValue } from "@/forms/types";
import { formRegistry } from "@/lib/schemas";
import {
  BACKGROUND_TAG,
  getHcgSectionFields,
  groupFieldsBySection,
  HCG_PRINCIPLES,
  planQueries,
} from "./query-planner";

// Real field names for sections.prompt-7, taken from
// src/forms/hcg-self-assessment/schema.ts (not from getSectionFieldMap:
// that helper only returns each section's *first* field for this schema —
// see query-planner.ts for why — so the two real field names are hardcoded
// here after reading the schema directly).
const PROMPT_7_FIELD_A = "q16-innovation-function";
const PROMPT_7_FIELD_B = "q19-future-scenarios";

describe("planQueries", () => {
  it("returns 9 queries: 8 principle queries plus 1 background query", () => {
    const queries = planQueries({});

    expect(queries).toHaveLength(9);
    const tags = queries.map((q) => q.tag).sort();
    const expectedTags = [
      ...HCG_PRINCIPLES.map((p) => p.tag),
      BACKGROUND_TAG,
    ].sort();
    expect(tags).toEqual(expectedTags);
  });

  it("includes answers from both prompt-7 fields in the sections.prompt-7 query text", () => {
    const formData: Record<string, FieldValue> = {
      [PROMPT_7_FIELD_A]: "UNIQUE_INNOVATION_ANSWER",
      [PROMPT_7_FIELD_B]: "UNIQUE_FORESIGHT_ANSWER",
    };

    const queries = planQueries(formData);
    const prompt7 = queries.find((q) => q.tag === "sections.prompt-7");

    expect(prompt7).toBeDefined();
    expect(prompt7?.text).toContain("UNIQUE_INNOVATION_ANSWER");
    expect(prompt7?.text).toContain("UNIQUE_FORESIGHT_ANSWER");
  });

  it("truncates every query to at most 600 chars given absurdly long answers", () => {
    const longAnswer = "x".repeat(5000);
    const formData: Record<string, FieldValue> = {
      "project-description": longAnswer,
      "target-audience": longAnswer,
      "role-in-organization": longAnswer,
      [PROMPT_7_FIELD_A]: longAnswer,
      [PROMPT_7_FIELD_B]: longAnswer,
      "q1-budget-for-involvement": longAnswer,
      "q20-service-explanation": longAnswer,
    };

    const queries = planQueries(formData);

    expect(queries).toHaveLength(9);
    for (const query of queries) {
      expect(query.text.length).toBeLessThanOrEqual(600);
    }
  });

  it("excludes 'dont-know' answers from query text", () => {
    const formData: Record<string, FieldValue> = {
      [PROMPT_7_FIELD_A]: "dont-know",
      [PROMPT_7_FIELD_B]: "UNIQUE_FORESIGHT_ANSWER",
    };

    const queries = planQueries(formData);
    const prompt7 = queries.find((q) => q.tag === "sections.prompt-7");

    expect(prompt7?.text).not.toContain("dont-know");
    expect(prompt7?.text).toContain("UNIQUE_FORESIGHT_ANSWER");
  });
});

describe("groupFieldsBySection", () => {
  it("throws when a field precedes the first sectionKey-tagged field", () => {
    const schema = z.object({
      // No sectionKey, and it's the first field — nothing to belong to yet.
      leading: z.string().register(formRegistry, {
        inputType: "text",
        labelKey: "leading",
      }),
      a: z.string().register(formRegistry, {
        inputType: "text",
        labelKey: "a",
        sectionKey: "sections.one",
      }),
    });

    expect(() => groupFieldsBySection(schema)).toThrow(
      /precedes the first sectionKey-tagged field/,
    );
  });

  it("throws when a sectionKey is reused on a later, non-contiguous field", () => {
    const schema = z.object({
      a: z.string().register(formRegistry, {
        inputType: "text",
        labelKey: "a",
        sectionKey: "sections.one",
      }),
      b: z.string().register(formRegistry, {
        inputType: "text",
        labelKey: "b",
        sectionKey: "sections.two",
      }),
      // Reuses "sections.one" after "sections.two" started — would silently
      // discard field "a" from its group if not guarded.
      c: z.string().register(formRegistry, {
        inputType: "text",
        labelKey: "c",
        sectionKey: "sections.one",
      }),
    });

    expect(() => groupFieldsBySection(schema)).toThrow(
      /registered on more than one field group/,
    );
  });
});

describe("getHcgSectionFields", () => {
  it("groups sections.prompt-7 into more than one field, matching what planQueries injects", () => {
    const fields = getHcgSectionFields();
    const prompt7Fields = fields["sections.prompt-7"];

    expect(prompt7Fields).toBeDefined();
    expect(prompt7Fields?.length).toBeGreaterThan(1);
    expect(prompt7Fields).toEqual([
      "q16-innovation-function",
      "q19-future-scenarios",
    ]);

    // Confirm this is the exact same field set planQueries uses to build
    // the sections.prompt-7 query text.
    const formData: Record<string, FieldValue> = {
      "q16-innovation-function": "UNIQUE_A",
      "q19-future-scenarios": "UNIQUE_B",
    };
    const prompt7Query = planQueries(formData).find(
      (q) => q.tag === "sections.prompt-7",
    );
    expect(prompt7Query?.text).toContain("UNIQUE_A");
    expect(prompt7Query?.text).toContain("UNIQUE_B");
  });
});
