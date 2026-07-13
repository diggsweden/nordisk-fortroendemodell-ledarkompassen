import { describe, expect, it } from "vitest";

import type { FormSectionDef } from "@/forms/types";
import { buildFieldPageMap, buildWizardPages } from "./form-wizard";

const t = (key: string) => `T(${key})`;

const sections: FormSectionDef[] = [
  { key: "sections.context", numbered: false },
  {
    key: "sections.prompt-1",
    descriptionKey: "sections.descriptions.prompt-1",
  },
  {
    key: "sections.prompt-2",
    descriptionKey: "sections.descriptions.prompt-2",
  },
];

const fields = [
  { id: "project-description", sectionKey: "sections.context" },
  { id: "target-audience", sectionKey: "sections.context" },
  { id: "q1", sectionKey: "sections.prompt-1" },
  { id: "q2", sectionKey: "sections.prompt-1" },
  { id: "q3", sectionKey: "sections.prompt-2" },
];

describe("buildWizardPages", () => {
  it("defaults to one page per section, in section order", () => {
    const pages = buildWizardPages({ fields, sections, t });

    expect(pages).toHaveLength(3);
    expect(pages[0]).toMatchObject({
      page: 1,
      title: "T(sections.context)",
      numberedIndex: null,
      numberedTotal: 2,
      fieldIds: ["project-description", "target-audience"],
    });
    expect(pages[1]).toMatchObject({
      page: 2,
      title: "T(sections.prompt-1)",
      description: "T(sections.descriptions.prompt-1)",
      numberedIndex: 1,
      numberedTotal: 2,
      fieldIds: ["q1", "q2"],
    });
    expect(pages[2]).toMatchObject({ page: 3, numberedIndex: 2 });
  });

  it("groups multiple sections onto one page via explicit pages", () => {
    const pages = buildWizardPages({
      fields,
      sections,
      pages: [["sections.context"], ["sections.prompt-1", "sections.prompt-2"]],
      t,
    });

    expect(pages).toHaveLength(2);
    expect(pages[1].fieldIds).toEqual(["q1", "q2", "q3"]);
    expect(pages[1].sections.map((s) => s.key)).toEqual([
      "sections.prompt-1",
      "sections.prompt-2",
    ]);
    // Page title falls back to the first section's title
    expect(pages[1].title).toBe("T(sections.prompt-1)");
  });

  it("preserves schema field order within a section", () => {
    const shuffled = [fields[2], fields[0], fields[3], fields[1], fields[4]];
    const pages = buildWizardPages({ fields: shuffled, sections, t });
    // Field order within a page follows input (schema) order
    expect(pages[0].fieldIds).toEqual([
      "project-description",
      "target-audience",
    ]);
    expect(pages[1].fieldIds).toEqual(["q1", "q2"]);
  });

  it("throws when a field has no sectionKey", () => {
    expect(() =>
      buildWizardPages({ fields: [{ id: "orphan" }], sections, t }),
    ).toThrow(/orphan.*sectionKey/);
  });

  it("throws when a field references an unknown section", () => {
    expect(() =>
      buildWizardPages({
        fields: [{ id: "x", sectionKey: "sections.nope" }],
        sections,
        t,
      }),
    ).toThrow(/sections\.nope/);
  });

  it("throws when pages reference an unknown section key", () => {
    expect(() =>
      buildWizardPages({ fields, sections, pages: [["sections.nope"]], t }),
    ).toThrow(/sections\.nope/);
  });

  it("throws when a section is missing from pages or duplicated", () => {
    expect(() =>
      buildWizardPages({ fields, sections, pages: [["sections.context"]], t }),
    ).toThrow(/exactly once/);
    expect(() =>
      buildWizardPages({
        fields,
        sections,
        pages: [
          ["sections.context", "sections.prompt-1"],
          ["sections.prompt-1", "sections.prompt-2"],
        ],
        t,
      }),
    ).toThrow(/exactly once/);
  });

  it("throws when pages contains an empty group", () => {
    expect(() =>
      buildWizardPages({
        fields,
        sections,
        pages: [
          ["sections.context"],
          [],
          ["sections.prompt-1", "sections.prompt-2"],
        ],
        t,
      }),
    ).toThrow(/pages\[1\] is empty/);
  });

  it("throws when sections is empty", () => {
    expect(() => buildWizardPages({ fields: [], sections: [], t })).toThrow(
      /at least one section/,
    );
  });

  it("marks every page unnumbered when all sections are unnumbered", () => {
    const unnumbered: FormSectionDef[] = [
      { key: "sections.context", numbered: false },
      { key: "sections.prompt-1", numbered: false },
      { key: "sections.prompt-2", numbered: false },
    ];
    const pages = buildWizardPages({ fields, sections: unnumbered, t });

    expect(pages).toHaveLength(3);
    for (const page of pages) {
      expect(page.numberedIndex).toBeNull();
      expect(page.numberedTotal).toBe(0);
    }
  });
});

describe("buildFieldPageMap", () => {
  it("maps every field id to its page", () => {
    const pages = buildWizardPages({ fields, sections, t });
    const map = buildFieldPageMap(pages);

    expect(map.get("q1")?.page).toBe(2);
    expect(map.get("project-description")?.page).toBe(1);
    expect(map.get("missing")).toBeUndefined();
  });
});
