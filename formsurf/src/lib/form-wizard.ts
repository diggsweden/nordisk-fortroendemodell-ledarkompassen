/**
 * Wizard page derivation — the single source of truth for which page a
 * field is on.
 *
 * Pages are DERIVED from section membership (`sectionKey` in field meta)
 * plus the form's ordered `sections` definition. Page numbers are never
 * written by hand. Consumers: server prompt context (FormService), client
 * wizard rendering (FormContent/WizardNav), per-page validation
 * (useWizard), and AI tool output enrichment (editFields/navigateForm).
 */

import type { FormSectionDef } from "@/forms/types";

/** A resolved section on a wizard page. */
export type WizardPageSection = {
  key: string;
  title: string;
  description?: string;
  numbered: boolean;
  fieldIds: string[];
};

/** A resolved, serializable wizard page (safe to pass to Client Components). */
export type WizardPage = {
  /** 1-based page number */
  page: number;
  /** Display title — the first section's resolved title */
  title: string;
  /** Info tooltip for the page (first section's description) */
  description?: string;
  /** 1-based position among numbered pages, null when the page is unnumbered */
  numberedIndex: number | null;
  /** Total count of numbered pages in the form */
  numberedTotal: number;
  sections: WizardPageSection[];
  /** All field ids on this page, in schema order */
  fieldIds: string[];
};

type FieldRef = { id: string; sectionKey?: string };

type BuildWizardPagesOptions = {
  /** Fields in schema order (id + registered sectionKey) */
  fields: FieldRef[];
  /** Ordered section definitions from the form */
  sections: FormSectionDef[];
  /**
   * Optional page grouping (arrays of section keys); default one page per
   * section. Page order follows this array, not the `sections` array.
   */
  pages?: string[][];
  /** Translator resolving section title/description keys */
  t: (key: string) => string;
};

/**
 * Derive wizard pages from section definitions and field membership.
 *
 * Invariants (throw on violation — these are form-definition bugs):
 * - `sections` is non-empty
 * - every field declares a `sectionKey` that exists in `sections`
 * - `pages`, when given, contains every section key exactly once and has
 *   no empty pages
 */
export function buildWizardPages(
  options: BuildWizardPagesOptions,
): WizardPage[] {
  const { fields, sections, t } = options;
  if (sections.length === 0) {
    throw new Error(
      "buildWizardPages requires at least one section definition",
    );
  }
  const sectionKeys = new Set(sections.map((s) => s.key));

  // Validate field membership and group field ids by section (schema order).
  const fieldsBySection = new Map<string, string[]>();
  for (const field of fields) {
    if (!field.sectionKey) {
      throw new Error(
        `Field "${field.id}" has no sectionKey but the form defines sections`,
      );
    }
    if (!sectionKeys.has(field.sectionKey)) {
      throw new Error(
        `Field "${field.id}" references unknown section "${field.sectionKey}"`,
      );
    }
    const list = fieldsBySection.get(field.sectionKey) ?? [];
    list.push(field.id);
    fieldsBySection.set(field.sectionKey, list);
  }

  // Resolve page grouping — default: one page per section.
  const grouping = options.pages ?? sections.map((s) => [s.key]);

  const seen = new Map<string, number>();
  for (const [groupIdx, group] of grouping.entries()) {
    if (group.length === 0) {
      throw new Error(
        `pages[${groupIdx}] is empty — every page needs at least one section`,
      );
    }
    for (const key of group) {
      if (!sectionKeys.has(key)) {
        throw new Error(`pages references unknown section "${key}"`);
      }
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  for (const key of sectionKeys) {
    if ((seen.get(key) ?? 0) !== 1) {
      throw new Error(
        `Section "${key}" must appear exactly once in pages (found ${seen.get(key) ?? 0} times)`,
      );
    }
  }

  const sectionByKey = new Map(sections.map((s) => [s.key, s]));

  // A page is numbered when any of its sections is numbered.
  const pageNumbered = grouping.map((group) =>
    group.some((key) => sectionByKey.get(key)?.numbered !== false),
  );
  const numberedTotal = pageNumbered.filter(Boolean).length;

  let numberedSoFar = 0;
  return grouping.map((group, idx) => {
    const resolvedSections: WizardPageSection[] = group.map((key) => {
      const def = sectionByKey.get(key) as FormSectionDef;
      return {
        key,
        title: t(key),
        description: def.descriptionKey ? t(def.descriptionKey) : undefined,
        numbered: def.numbered !== false,
        fieldIds: fieldsBySection.get(key) ?? [],
      };
    });

    const numbered = pageNumbered[idx];
    if (numbered) numberedSoFar += 1;

    return {
      page: idx + 1,
      title: resolvedSections[0].title,
      description: resolvedSections[0].description,
      numberedIndex: numbered ? numberedSoFar : null,
      numberedTotal,
      sections: resolvedSections,
      fieldIds: resolvedSections.flatMap((s) => s.fieldIds),
    };
  });
}

/** Index pages by field id for O(1) "which page is this field on" lookups. */
export function buildFieldPageMap(
  pages: WizardPage[],
): Map<string, WizardPage> {
  const map = new Map<string, WizardPage>();
  for (const page of pages) {
    for (const fieldId of page.fieldIds) {
      map.set(fieldId, page);
    }
  }
  return map;
}
