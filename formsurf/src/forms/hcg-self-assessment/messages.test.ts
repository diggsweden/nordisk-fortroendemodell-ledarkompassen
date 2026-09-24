import { describe, expect, it } from "vitest";

import { displayTerm, WORD_LISTS } from "./analysis-register";
import da from "./messages/da.json" with { type: "json" };
import en from "./messages/en.json" with { type: "json" };
import fi from "./messages/fi.json" with { type: "json" };
import is from "./messages/is.json" with { type: "json" };
import no from "./messages/no.json" with { type: "json" };
import sv from "./messages/sv.json" with { type: "json" };

const LOCALES = { sv, en, no, da, fi, is } as const;

/**
 * Labels the client has decided to keep: the practice level and the
 * per-principle risk badge are estimates they consider fine, so their label
 * words ("Avancerad", "Hög risk") are exempt from the register lint.
 */
const KEPT_BY_CLIENT_DECISION = new Set(["practiceLevelLabels", "riskLabels"]);

describe("HCG report labels follow the register", () => {
  for (const [locale, messages] of Object.entries(LOCALES)) {
    it(`${locale}: no graded or prescriptive label under report.*`, () => {
      const report = Object.fromEntries(
        Object.entries(messages.report).filter(
          ([key]) => !KEPT_BY_CLIENT_DECISION.has(key),
        ),
      );
      // A scan over checked-in UI copy, not over generated prose: these
      // strings are fixed, so a word match here is a fact, not a guess.
      const list = WORD_LISTS[locale] ?? WORD_LISTS.en;
      const banned = [...list.evaluative, ...list.jargon].map(displayTerm);
      const hits: string[] = [];
      const walk = (value: unknown, path: string) => {
        if (typeof value === "string") {
          for (const term of banned) {
            if (value.toLowerCase().includes(term.toLowerCase())) {
              hits.push(`${path}: ${term}`);
            }
          }
        } else if (value !== null && typeof value === "object") {
          for (const [key, nested] of Object.entries(value)) {
            walk(nested, path ? `${path}.${key}` : key);
          }
        }
      };
      walk(report, "");
      expect(hits).toEqual([]);
    });
  }

  it("names the discussion points, not recommendations, in every locale", () => {
    for (const messages of Object.values(LOCALES)) {
      expect(messages.report.areas.topRecommendations).not.toMatch(
        /rekommendation|recommendation|anbefaling|suositu|ráðlegging/i,
      );
      expect(
        messages.report.sections.implementationRecommendations,
      ).not.toMatch(
        /rekommendation|recommendation|anbefaling|suositu|ráðlegging/i,
      );
      expect(messages.report.implementationIntro).not.toMatch(
        /rekommendation|recommendation|anbefaling|suositu|ráðlegging/i,
      );
    }
  });
});
