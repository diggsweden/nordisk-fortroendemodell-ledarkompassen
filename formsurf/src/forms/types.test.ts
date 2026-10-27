import { describe, expect, it } from "vitest";

import { getFormLandingPage } from "./types";

describe("getFormLandingPage", () => {
  const landingPages = {
    sv: "https://example.org/sv",
    en: "https://example.org/en",
  };

  it("returns the page for the locale", () => {
    expect(getFormLandingPage({ landingPages }, "sv")).toBe(
      "https://example.org/sv",
    );
  });

  it("falls back to English for a locale without a page", () => {
    expect(getFormLandingPage({ landingPages }, "fi")).toBe(
      "https://example.org/en",
    );
  });

  it("is undefined when neither the locale nor English has a page", () => {
    expect(
      getFormLandingPage(
        { landingPages: { sv: "https://example.org/sv" } },
        "da",
      ),
    ).toBeUndefined();
    expect(getFormLandingPage({}, "sv")).toBeUndefined();
  });
});
