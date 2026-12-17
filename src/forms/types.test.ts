import { describe, expect, it } from "vitest";

import { type Form, getFormLandingPage, getMessages } from "./types";

describe("getMessages", () => {
  const form = {
    id: "test-form",
    messages: { en: async () => ({ default: { title: "Test" } }) },
  } as unknown as Form;

  it("loads the messages for a supported locale", async () => {
    await expect(getMessages(form, "en")).resolves.toEqual({ title: "Test" });
  });

  it.each(["sv", "constructor", "toString", "__proto__"])(
    "rejects %s, which the form has no loader for",
    async (locale) => {
      await expect(getMessages(form, locale)).rejects.toThrow(
        `Form "test-form" does not support locale "${locale}"`,
      );
    },
  );
});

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
