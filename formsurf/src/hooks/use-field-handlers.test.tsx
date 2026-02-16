import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { FieldHandler } from "./types";
import { FieldHandlersProvider, useFieldHandlers } from "./use-field-handlers";

function createMockHandler(overrides?: Partial<FieldHandler>): FieldHandler {
  return {
    suggestEdit: vi.fn(),
    highlight: vi.fn(),
    clearHighlight: vi.fn(),
    confirmSuggestion: vi.fn(),
    rejectSuggestion: vi.fn(),
    getMetadata: vi.fn(() => ({
      isHighlighted: false,
      editSuggestion: null,
    })),
    ...overrides,
  };
}

function ProviderWrapper({ children }: { children: ReactNode }) {
  return <FieldHandlersProvider>{children}</FieldHandlersProvider>;
}

describe("useFieldHandlers", () => {
  it("throws when used outside of FieldHandlersProvider", () => {
    expect(() => {
      renderHook(() => useFieldHandlers());
    }).toThrow("useFieldHandlers must be used within a FieldHandlersProvider");
  });

  it("returns undefined for unregistered field", () => {
    const { result } = renderHook(() => useFieldHandlers(), {
      wrapper: ProviderWrapper,
    });

    expect(result.current.getHandler("nonexistent")).toBeUndefined();
  });

  it("registers and retrieves a handler", () => {
    const { result } = renderHook(() => useFieldHandlers(), {
      wrapper: ProviderWrapper,
    });

    const handler = createMockHandler();
    result.current.registerHandler("email", handler);

    expect(result.current.getHandler("email")).toBe(handler);
  });

  it("unregisters a handler", () => {
    const { result } = renderHook(() => useFieldHandlers(), {
      wrapper: ProviderWrapper,
    });

    const handler = createMockHandler();
    result.current.registerHandler("email", handler);
    result.current.unregisterHandler("email");

    expect(result.current.getHandler("email")).toBeUndefined();
  });

  it("returns all registered field IDs", () => {
    const { result } = renderHook(() => useFieldHandlers(), {
      wrapper: ProviderWrapper,
    });

    result.current.registerHandler("email", createMockHandler());
    result.current.registerHandler("name", createMockHandler());
    result.current.registerHandler("phone", createMockHandler());

    const fieldIds = result.current.getAllFieldIds();
    expect(fieldIds).toHaveLength(3);
    expect(fieldIds).toContain("email");
    expect(fieldIds).toContain("name");
    expect(fieldIds).toContain("phone");
  });

  it("collects metadata from all handlers", () => {
    const { result } = renderHook(() => useFieldHandlers(), {
      wrapper: ProviderWrapper,
    });

    result.current.registerHandler(
      "email",
      createMockHandler({
        getMetadata: () => ({ isHighlighted: true, editSuggestion: null }),
      }),
    );
    result.current.registerHandler(
      "name",
      createMockHandler({
        getMetadata: () => ({ isHighlighted: false, editSuggestion: null }),
      }),
    );

    const metadata = result.current.getAllMetadata();
    expect(metadata.email.isHighlighted).toBe(true);
    expect(metadata.name.isHighlighted).toBe(false);
  });

  it("allows calling handler methods through getHandler", () => {
    const { result } = renderHook(() => useFieldHandlers(), {
      wrapper: ProviderWrapper,
    });

    const handler = createMockHandler();
    result.current.registerHandler("email", handler);

    result.current.getHandler("email")?.highlight();
    expect(handler.highlight).toHaveBeenCalled();

    result.current
      .getHandler("email")
      ?.suggestEdit("test@example.com", "Auto-filled");
    expect(handler.suggestEdit).toHaveBeenCalledWith(
      "test@example.com",
      "Auto-filled",
    );
  });
});
