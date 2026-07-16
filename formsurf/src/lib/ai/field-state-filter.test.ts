import { describe, expect, it } from "vitest";

import type { EditSuggestion, FieldState } from "@/lib/schemas/field-state";
import {
  committedFieldValue,
  shouldSendFieldToModel,
} from "./field-state-filter";

const field = (state: Partial<FieldState>): FieldState => ({ ...state });

const suggestion = (over: Partial<EditSuggestion>): EditSuggestion => ({
  status: "pending",
  originalValue: "",
  suggestedValue: "AI value",
  ...over,
});

describe("shouldSendFieldToModel", () => {
  describe("value presence", () => {
    it("includes a non-empty string", () => {
      expect(shouldSendFieldToModel(field({ value: "abc" }))).toBe(true);
    });

    it("excludes an empty string", () => {
      expect(shouldSendFieldToModel(field({ value: "" }))).toBe(false);
    });

    it("excludes null / undefined", () => {
      expect(shouldSendFieldToModel(field({ value: null }))).toBe(false);
      expect(shouldSendFieldToModel(field({ value: undefined }))).toBe(false);
      expect(shouldSendFieldToModel(field({}))).toBe(false);
    });

    it("excludes an empty array but includes a non-empty one", () => {
      expect(shouldSendFieldToModel(field({ value: [] }))).toBe(false);
      expect(shouldSendFieldToModel(field({ value: ["x"] }))).toBe(true);
    });

    it("treats booleans and zero as real values", () => {
      expect(shouldSendFieldToModel(field({ value: false }))).toBe(true);
      expect(shouldSendFieldToModel(field({ value: 0 }))).toBe(true);
    });
  });

  describe("AI state forces inclusion even when empty", () => {
    it("includes an empty field that is highlighted", () => {
      expect(
        shouldSendFieldToModel(field({ value: "", isHighlighted: true })),
      ).toBe(true);
    });

    it("includes an empty field with a pending suggestion", () => {
      expect(
        shouldSendFieldToModel(
          field({
            value: "",
            editSuggestion: {
              status: "pending",
              suggestedValue: "x",
              originalValue: "",
            },
          }),
        ),
      ).toBe(true);
    });

    it("includes an empty field with a rejected suggestion", () => {
      expect(
        shouldSendFieldToModel(
          field({
            value: "",
            editSuggestion: {
              status: "rejected",
              suggestedValue: "x",
              originalValue: "",
            },
          }),
        ),
      ).toBe(true);
    });
  });

  it("excludes a fully empty, untouched field", () => {
    expect(
      shouldSendFieldToModel(
        field({ value: "", isHighlighted: false, editSuggestion: null }),
      ),
    ).toBe(false);
  });
});

describe("committedFieldValue", () => {
  it("returns the original value while a suggestion is pending", () => {
    // RHF holds the suggested value for display, but it is not committed yet.
    expect(
      committedFieldValue(
        "AI value",
        suggestion({ status: "pending", originalValue: "typed by user" }),
      ),
    ).toBe("typed by user");
  });

  it("returns an empty original for a pending suggestion on a blank field", () => {
    expect(
      committedFieldValue("AI value", suggestion({ originalValue: "" })),
    ).toBe("");
  });

  it("returns the RHF value once the suggestion is confirmed", () => {
    expect(
      committedFieldValue("AI value", suggestion({ status: "confirmed" })),
    ).toBe("AI value");
  });

  it("returns the RHF value for a rejected suggestion", () => {
    // reject restores the original into RHF, so the RHF value is correct.
    expect(
      committedFieldValue("typed by user", suggestion({ status: "rejected" })),
    ).toBe("typed by user");
  });

  it("returns the RHF value when there is no suggestion", () => {
    expect(committedFieldValue("plain value", null)).toBe("plain value");
    expect(committedFieldValue("plain value", undefined)).toBe("plain value");
  });
});
