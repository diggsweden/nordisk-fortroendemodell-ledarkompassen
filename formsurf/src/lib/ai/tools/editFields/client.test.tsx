import { describe, expect, it, vi } from "vitest";

import type { ClientToolContext } from "../types";
import { executor } from "./client";

function makeHandler() {
  return {
    suggestEdit: vi.fn(),
    highlight: vi.fn(),
    clearHighlight: vi.fn(),
    confirmSuggestion: vi.fn(),
    rejectSuggestion: vi.fn(),
    getMetadata: vi.fn(() => ({ isHighlighted: false, editSuggestion: null })),
  };
}

describe("editFields executor — page attribution", () => {
  it("annotates each successful edit with page and currentPage", async () => {
    const handler = makeHandler();
    const ctx: ClientToolContext = {
      getHandler: vi.fn(() => handler),
      getAllFieldIds: vi.fn(() => ["q1"]),
      wizard: {
        getCurrentPage: vi.fn(() => 4),
        getPageCount: vi.fn(() => 9),
        goToPage: vi.fn(),
        getFieldPage: vi.fn(() => 2),
      },
    };

    const output = await executor(ctx)({
      edits: [{ fieldName: "q1", suggestedValue: "5", reasoning: "r" }],
    });

    expect(output.results[0]).toEqual({
      fieldName: "q1",
      status: "success",
      page: 2,
    });
    expect(output.currentPage).toEqual(4);
    expect(handler.suggestEdit).toHaveBeenCalledWith("5", "r");
  });

  it("omits page attribution on single-page forms", async () => {
    const handler = makeHandler();
    const ctx: ClientToolContext = {
      getHandler: vi.fn(() => handler),
      getAllFieldIds: vi.fn(() => ["q1"]),
      wizard: null,
    };

    const output = await executor(ctx)({
      edits: [{ fieldName: "q1", suggestedValue: "5", reasoning: "r" }],
    });

    expect(output.results[0]).toEqual({ fieldName: "q1", status: "success" });
  });

  it("omits page attribution when the field is not in the page map", async () => {
    const handler = makeHandler();
    const ctx: ClientToolContext = {
      getHandler: vi.fn(() => handler),
      getAllFieldIds: vi.fn(() => ["q1"]),
      wizard: {
        getCurrentPage: vi.fn(() => 4),
        getPageCount: vi.fn(() => 9),
        goToPage: vi.fn(),
        getFieldPage: vi.fn(() => undefined),
      },
    };

    const output = await executor(ctx)({
      edits: [{ fieldName: "q1", suggestedValue: "5", reasoning: "r" }],
    });

    expect(output.results[0]).toEqual({ fieldName: "q1", status: "success" });
  });

  it("still reports unknown fields as errors with available fields listed", async () => {
    const ctx: ClientToolContext = {
      getHandler: vi.fn(() => undefined),
      getAllFieldIds: vi.fn(() => ["a", "b"]),
      wizard: null,
    };

    const output = await executor(ctx)({
      edits: [{ fieldName: "nope", suggestedValue: "x", reasoning: "r" }],
    });

    expect(output.results[0]).toMatchObject({
      fieldName: "nope",
      status: "error",
    });
    expect((output.results[0] as { error: string }).error).toMatch(/a, b/);
  });
});

describe("editFields executor — masked values", () => {
  it("refuses a suggestion that holds a masking placeholder", async () => {
    const handler = makeHandler();
    const ctx: ClientToolContext = {
      getHandler: vi.fn(() => handler),
      getAllFieldIds: vi.fn(() => ["contact"]),
      wizard: null,
    };

    const output = await executor(ctx)({
      edits: [
        {
          fieldName: "contact",
          suggestedValue: "Mejla [EMAIL]",
          reasoning: "r",
        },
      ],
    });

    expect(handler.suggestEdit).not.toHaveBeenCalled();
    expect(output.results[0]).toEqual({
      fieldName: "contact",
      status: "error",
      error: expect.stringContaining("[EMAIL]"),
    });
  });
});
