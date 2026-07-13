import { describe, expect, it } from "vitest";
import { z } from "zod";

import { formRegistry, getSectionFieldMap } from "./types";

describe("getSectionFieldMap", () => {
  it("groups field names by their registered sectionKey, preserving order", () => {
    const schema = z.object({
      a: z.string().register(formRegistry, {
        inputType: "text",
        labelKey: "a",
        sectionKey: "sections.one",
      }),
      b: z.string().optional().register(formRegistry, {
        inputType: "text",
        labelKey: "b",
        sectionKey: "sections.two",
      }),
      c: z.string().register(formRegistry, {
        inputType: "text",
        labelKey: "c",
        sectionKey: "sections.one",
      }),
      // No sectionKey — must be excluded
      d: z
        .string()
        .register(formRegistry, { inputType: "text", labelKey: "d" }),
    });

    expect(getSectionFieldMap(schema)).toEqual({
      "sections.one": ["a", "c"],
      "sections.two": ["b"],
    });
  });
});
