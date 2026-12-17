import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useFieldIds } from "./use-field-ids";

describe("useFieldIds", () => {
  it("generates consistent ID structure for a field name", () => {
    const { result } = renderHook(() => useFieldIds("email"));

    expect(result.current.inputId).toContain("email");
    expect(result.current.errorId).toContain("email");
    expect(result.current.errorId).toContain("error");
    expect(result.current.descriptionId).toContain("email");
    expect(result.current.descriptionId).toContain("desc");
  });

  it("generates unique IDs for different field names", () => {
    const { result: emailIds } = renderHook(() => useFieldIds("email"));
    const { result: nameIds } = renderHook(() => useFieldIds("name"));

    expect(emailIds.current.inputId).not.toBe(nameIds.current.inputId);
    expect(emailIds.current.errorId).not.toBe(nameIds.current.errorId);
    expect(emailIds.current.descriptionId).not.toBe(
      nameIds.current.descriptionId,
    );
  });

  it("includes the field name in all generated IDs", () => {
    const { result } = renderHook(() => useFieldIds("firstName"));

    expect(result.current.inputId).toMatch(/^firstName-/);
    expect(result.current.errorId).toMatch(/^firstName-error-/);
    expect(result.current.descriptionId).toMatch(/^firstName-desc-/);
  });

  it("returns all three ID types (inputId, errorId, descriptionId)", () => {
    const { result } = renderHook(() => useFieldIds("phone"));

    expect(result.current).toHaveProperty("inputId");
    expect(result.current).toHaveProperty("errorId");
    expect(result.current).toHaveProperty("descriptionId");

    // Each ID should be a non-empty string
    expect(typeof result.current.inputId).toBe("string");
    expect(typeof result.current.errorId).toBe("string");
    expect(typeof result.current.descriptionId).toBe("string");
    expect(result.current.inputId.length).toBeGreaterThan(0);
    expect(result.current.errorId.length).toBeGreaterThan(0);
    expect(result.current.descriptionId.length).toBeGreaterThan(0);
  });
});
