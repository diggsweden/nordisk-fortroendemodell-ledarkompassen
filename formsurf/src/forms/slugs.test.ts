import { describe, expect, it } from "vitest";
import { getFormIdBySlug, getFormSlug } from "./slugs";

describe("getFormSlug", () => {
  it("returns the Swedish slug for ai-risk-assessment", () => {
    expect(getFormSlug("ai-risk-assessment", "sv")).toBe("sjalvskattning");
  });

  it("returns the English slug for ai-risk-assessment", () => {
    expect(getFormSlug("ai-risk-assessment", "en")).toBe("self-assessment");
  });

  it("returns undefined for an unknown form ID", () => {
    expect(getFormSlug("nonexistent-form", "sv")).toBeUndefined();
  });

  it("returns undefined for an unsupported locale", () => {
    expect(getFormSlug("ai-risk-assessment", "zh")).toBeUndefined();
  });
});

describe("getFormIdBySlug", () => {
  it("resolves Swedish slug to form ID", () => {
    expect(getFormIdBySlug("sjalvskattning", "sv")).toBe("ai-risk-assessment");
  });

  it("resolves English slug to form ID", () => {
    expect(getFormIdBySlug("self-assessment", "en")).toBe("ai-risk-assessment");
  });

  it("resolves Danish slug to form ID", () => {
    expect(getFormIdBySlug("selvvurdering", "da")).toBe("ai-risk-assessment");
  });

  it("returns undefined for unknown slug", () => {
    expect(getFormIdBySlug("unknown-slug", "sv")).toBeUndefined();
  });

  it("returns undefined when slug exists but for a different locale", () => {
    expect(getFormIdBySlug("sjalvskattning", "en")).toBeUndefined();
  });
});
