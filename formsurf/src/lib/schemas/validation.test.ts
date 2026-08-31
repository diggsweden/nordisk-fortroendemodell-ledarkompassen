/**
 * Tests for the zod v4 locale-aware validation error map.
 *
 * Exercises createI18nErrorMap through real zod parses (per-parse `error`
 * option) with a real next-intl translator over the English catalog, so the
 * tests pin the actual issue shapes zod v4 produces — not hand-built issue
 * objects.
 */

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import en from "@/messages/en.json";

import { createI18nErrorMap } from "./validation";

const t = createTranslator({
  locale: "en",
  messages: en,
  onError(error) {
    throw error;
  },
});

const errorMap = createI18nErrorMap(t);

function firstMessage(result: z.ZodSafeParseResult<unknown>): string {
  if (result.success) throw new Error("expected parse to fail");
  return result.error.issues[0].message;
}

describe("createI18nErrorMap", () => {
  describe("required fields", () => {
    it("maps an empty required string (too_small, min 1) to the required message", () => {
      const result = z.string().min(1).safeParse("", { error: errorMap });
      expect(firstMessage(result)).toBe("This field is required");
    });

    it("maps a missing value (invalid_type, undefined input) to the required message", () => {
      const result = z.string().safeParse(undefined, { error: errorMap });
      expect(firstMessage(result)).toBe("This field is required");
    });

    it("maps a null value (invalid_type, null input) to the required message", () => {
      const result = z.string().safeParse(null, { error: errorMap });
      expect(firstMessage(result)).toBe("This field is required");
    });

    it("maps a missing enum selection (invalid_value, nullish input) to the required message", () => {
      const missing = z.enum(["a", "b"]).safeParse(undefined, {
        error: errorMap,
      });
      expect(firstMessage(missing)).toBe("This field is required");

      const nulled = z.enum(["a", "b"]).safeParse(null, { error: errorMap });
      expect(firstMessage(nulled)).toBe("This field is required");
    });

    it("maps an empty required array (too_small, min 1) to the required message", () => {
      const result = z
        .array(z.string())
        .min(1)
        .safeParse([], { error: errorMap });
      expect(firstMessage(result)).toBe("This field is required");
    });

    it("maps an unchecked required checkbox (literal true) to the required message", () => {
      const result = z.literal(true).safeParse(false, { error: errorMap });
      expect(firstMessage(result)).toBe("This field is required");
    });
  });

  describe("length and range", () => {
    it("maps too_small on a string with minimum > 1 to lengthMin with the minimum", () => {
      const result = z.string().min(10).safeParse("short", { error: errorMap });
      expect(firstMessage(result)).toBe("Must be at least 10 characters");
    });

    it("maps too_big on a string to lengthMax with the maximum", () => {
      const result = z
        .string()
        .max(3)
        .safeParse("too long", { error: errorMap });
      expect(firstMessage(result)).toBe("Must be at most 3 characters");
    });

    it("maps too_small on an array to arrayMin", () => {
      const result = z
        .array(z.string())
        .min(2)
        .safeParse(["one"], { error: errorMap });
      expect(firstMessage(result)).toBe("Must have at least 2 items");
    });

    it("maps too_small on a number to numberMin", () => {
      const result = z.number().min(5).safeParse(2, { error: errorMap });
      expect(firstMessage(result)).toBe("Must be at least 5");
    });
  });

  describe("invalid values", () => {
    it("maps a wrong enum value (invalid_value, real input) to invalidEnum with options", () => {
      const result = z
        .enum(["yes", "no"])
        .safeParse("maybe", { error: errorMap });
      expect(firstMessage(result)).toBe(
        "Invalid option. Expected one of: yes, no",
      );
    });

    it("maps a type mismatch with a real input to invalidType", () => {
      const result = z.string().safeParse(42, { error: errorMap });
      expect(firstMessage(result)).toBe("Expected string, received number");
    });

    it("maps invalid_format email to the email message", () => {
      const result = z.email().safeParse("not-an-email", { error: errorMap });
      expect(firstMessage(result)).toBe("Please enter a valid email address");
    });

    it("maps invalid_format url to the url message", () => {
      const result = z.url().safeParse("not-a-url", { error: errorMap });
      expect(firstMessage(result)).toBe("Please enter a valid URL");
    });

    it("maps invalid_format regex to the generic format message", () => {
      const result = z
        .string()
        .regex(/^\d+$/)
        .safeParse("abc", { error: errorMap });
      expect(firstMessage(result)).toBe("Invalid format");
    });
  });

  describe("custom issues", () => {
    it("translates a custom issue carrying an i18nKey param", () => {
      const schema = z.string().superRefine((_, ctx) => {
        ctx.addIssue({
          code: "custom",
          params: { i18nKey: "forms.validation.answerAllInSection" },
        });
      });
      const result = schema.safeParse("anything", { error: errorMap });
      expect(firstMessage(result)).toBe(
        "Please answer all questions in this principle, or leave the entire principle blank.",
      );
    });

    it("leaves a custom issue with an explicit message untouched", () => {
      const schema = z.string().superRefine((_, ctx) => {
        ctx.addIssue({ code: "custom", message: "hardcoded" });
      });
      const result = schema.safeParse("anything", { error: errorMap });
      expect(firstMessage(result)).toBe("hardcoded");
    });
  });

  describe("fallback behavior", () => {
    it("returns undefined (zod default message) when the translation is missing", () => {
      const throwingT = () => {
        throw new Error("missing message");
      };
      const map = createI18nErrorMap(throwingT);
      const result = z.string().min(1).safeParse("", { error: map });
      // Falls through to zod's built-in English default.
      expect(firstMessage(result)).toBe(
        "Too small: expected string to have >=1 characters",
      );
    });
  });
});
