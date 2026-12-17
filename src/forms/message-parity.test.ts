/**
 * Every locale of a form's messages has exactly the keys English has. A key
 * missing in one locale renders as its raw path (`report.regulatory.…`) for
 * every user of that locale, and nothing else catches it.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FORMS_DIR = join(import.meta.dirname);

function leafKeys(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return [prefix];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    leafKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

function readKeys(file: string): string[] {
  return leafKeys(JSON.parse(readFileSync(file, "utf8"))).sort();
}

const forms = readdirSync(FORMS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => ({
    form: entry.name,
    dir: join(FORMS_DIR, entry.name, "messages"),
  }))
  .filter(({ dir }) => {
    try {
      return readdirSync(dir).includes("en.json");
    } catch {
      return false;
    }
  });

describe.each(forms)("$form messages", ({ dir }) => {
  const english = readKeys(join(dir, "en.json"));
  const locales = readdirSync(dir)
    .filter((file) => file.endsWith(".json") && file !== "en.json")
    .map((file) => file.replace(/\.json$/, ""));

  it.each(locales)("%s has the same keys as en", (locale) => {
    const keys = readKeys(join(dir, `${locale}.json`));
    expect({
      missing: english.filter((key) => !keys.includes(key)),
      extra: keys.filter((key) => !english.includes(key)),
    }).toEqual({ missing: [], extra: [] });
  });
});
