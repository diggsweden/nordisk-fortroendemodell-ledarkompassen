import { describe, expect, it } from "vitest";
import { getFormIdBySlug, getFormSlug } from "./slugs";

describe("getFormSlug", () => {
  it("returns the Swedish slug for ai-risk-assessment", () => {
    expect(getFormSlug("ai-risk-assessment", "sv")).toBe("sjalvskattning");
  });

  it("returns the English slug for ai-risk-assessment", () => {
    expect(getFormSlug("ai-risk-assessment", "en")).toBe("self-assessment");
  });

  it("returns the English slug for hcg-self-assessment", () => {
    expect(getFormSlug("hcg-self-assessment", "en")).toBe(
      "human-centric-governance",
    );
  });

  it("returns the Norwegian slug for hcg-self-assessment", () => {
    expect(getFormSlug("hcg-self-assessment", "no")).toBe(
      "menneskesentrert-styring",
    );
  });

  it("returns undefined for an unknown form ID", () => {
    expect(getFormSlug("nonexistent-form", "en")).toBeUndefined();
  });

  it("returns undefined for an unsupported locale", () => {
    expect(getFormSlug("hcg-self-assessment", "zh")).toBeUndefined();
  });
});

describe("getFormIdBySlug", () => {
  it("resolves Swedish slug to form ID", () => {
    expect(getFormIdBySlug("sjalvskattning", "sv")).toBe("ai-risk-assessment");
  });

  it("resolves English slug to form ID", () => {
    expect(getFormIdBySlug("human-centric-governance", "en")).toBe(
      "hcg-self-assessment",
    );
  });

  it("resolves Norwegian slug to form ID", () => {
    expect(getFormIdBySlug("menneskesentrert-styring", "no")).toBe(
      "hcg-self-assessment",
    );
  });

  it("returns undefined for unknown slug", () => {
    expect(getFormIdBySlug("unknown-slug", "en")).toBeUndefined();
  });

  it("returns undefined when slug exists but for a different locale", () => {
    expect(getFormIdBySlug("menneskesentrert-styring", "en")).toBeUndefined();
  });
});
