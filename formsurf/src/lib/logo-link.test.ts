import { describe, expect, it } from "vitest";

import { getLogoLink } from "./logo-link";

describe("getLogoLink", () => {
  const form = { landingPages: { sv: "https://example.org/sv" } };

  it("links to the form's landing page for the locale", () => {
    expect(getLogoLink(form, "sv")).toEqual({
      href: "https://example.org/sv",
      toFormPage: true,
    });
  });

  it("falls back to the Swedish portal home for sv", () => {
    expect(getLogoLink(undefined, "sv")).toEqual({
      href: "https://www.dataportal.se/",
      toFormPage: false,
    });
  });

  it("falls back to the English portal home for every other locale", () => {
    expect(getLogoLink(form, "en").href).toBe("https://www.dataportal.se/en");
    expect(getLogoLink(form, "fi").href).toBe("https://www.dataportal.se/en");
    expect(getLogoLink({}, "da").href).toBe("https://www.dataportal.se/en");
  });
});
