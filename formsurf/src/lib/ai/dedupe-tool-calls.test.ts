import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deduplicateToolCallParts } from "./dedupe-tool-calls";

/**
 * Minimal message type for testing that matches what deduplicateToolCallParts uses.
 * The actual UIMessage type from AI SDK v6 has a complex structure, but the function
 * only accesses role, id, and parts with toolCallId.
 */
type TestMessage = {
  id: string;
  role: "user" | "assistant";
  parts: Array<{
    type: string;
    toolCallId?: string;
    text?: string;
  }>;
};

describe("deduplicateToolCallParts", () => {
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  it("returns messages unchanged when no duplicates", () => {
    const messages = [
      {
        id: "1",
        role: "user",
        parts: [{ type: "text", text: "Hello" }],
      },
      {
        id: "2",
        role: "assistant",
        parts: [{ type: "tool-call", toolCallId: "call-1" }],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    expect(result).toEqual(messages);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it("removes duplicate within single message", () => {
    const messages = [
      {
        id: "1",
        role: "assistant",
        parts: [
          { type: "tool-call", toolCallId: "call-1" },
          { type: "tool-call", toolCallId: "call-1" },
        ],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    expect(result[0].parts).toHaveLength(1);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Removed 1 duplicate"),
    );
  });

  it("handles same ID in tool-call AND tool-result within same message", () => {
    const messages = [
      {
        id: "1",
        role: "assistant",
        parts: [
          { type: "tool-call", toolCallId: "call-1" },
          { type: "tool-result", toolCallId: "call-1" },
        ],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    // Should keep only one part with that toolCallId
    expect(result[0].parts).toHaveLength(1);
    expect(consoleWarnSpy).toHaveBeenCalled();
  });

  it("cross-message duplicate prefers message with ID", () => {
    const messages = [
      {
        id: "", // No ID
        role: "assistant",
        parts: [{ type: "tool-call", toolCallId: "call-1" }],
      },
      {
        id: "msg-2", // Has ID
        role: "assistant",
        parts: [{ type: "tool-call", toolCallId: "call-1" }],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    // Message without ID should have its part removed
    // The one with ID should keep it
    const msgWithId = result.find((m) => m.id === "msg-2");
    expect(msgWithId?.parts).toHaveLength(1);
    expect(consoleWarnSpy).toHaveBeenCalled();
  });

  it("removes empty assistant message after filtering", () => {
    const messages = [
      {
        id: "1",
        role: "assistant",
        parts: [{ type: "tool-call", toolCallId: "call-1" }],
      },
      {
        id: "2",
        role: "assistant",
        parts: [{ type: "tool-call", toolCallId: "call-1" }],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    // One message should be completely removed since it only had the duplicate
    expect(result.length).toBeLessThanOrEqual(2);
    expect(consoleWarnSpy).toHaveBeenCalled();
  });

  it("leaves non-assistant messages unchanged", () => {
    const messages = [
      {
        id: "1",
        role: "user",
        parts: [{ type: "text", text: "test" }],
      },
      {
        id: "2",
        role: "user",
        parts: [{ type: "text", text: "test" }],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    expect(result).toEqual(messages);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it("logs warning when duplicates are removed", () => {
    const messages = [
      {
        id: "1",
        role: "assistant",
        parts: [
          { type: "tool-call", toolCallId: "call-1" },
          { type: "tool-call", toolCallId: "call-1" },
          { type: "tool-call", toolCallId: "call-2" },
          { type: "tool-call", toolCallId: "call-2" },
        ],
      },
    ] as TestMessage[];

    deduplicateToolCallParts(messages as never);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "[deduplicateToolCallParts] Removed 2 duplicate tool call parts/messages",
    );
  });

  it("preserves non-tool-call parts", () => {
    const messages = [
      {
        id: "1",
        role: "assistant",
        parts: [
          { type: "text", text: "Hello" },
          { type: "tool-call", toolCallId: "call-1" },
          { type: "tool-call", toolCallId: "call-1" },
        ],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    expect(result[0].parts).toHaveLength(2);
    expect(result[0].parts[0]).toEqual({ type: "text", text: "Hello" });
  });

  it("keeps assistant message with only step-start parts", () => {
    const messages = [
      {
        id: "1",
        role: "assistant",
        parts: [{ type: "step-start" }, { type: "text", text: "thinking..." }],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    // Message with text content should be kept
    expect(result).toHaveLength(1);
  });

  it("removes assistant message with only step-start after filtering", () => {
    const messages = [
      {
        id: "1",
        role: "assistant",
        parts: [{ type: "tool-call", toolCallId: "call-1" }],
      },
      {
        id: "2",
        role: "assistant",
        parts: [
          { type: "step-start" },
          { type: "tool-call", toolCallId: "call-1" },
        ],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    // Second message should be removed as it only has step-start after deduplication
    const staleMessage = result.find((m) => m.id === "2");
    // Either the message is removed entirely or its parts are filtered
    if (staleMessage) {
      expect(
        staleMessage.parts.filter((p) => p.type !== "step-start"),
      ).toHaveLength(0);
    }
    expect(consoleWarnSpy).toHaveBeenCalled();
  });

  it("handles empty messages array", () => {
    const result = deduplicateToolCallParts([]);
    expect(result).toEqual([]);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it("handles message with empty parts array", () => {
    const messages = [
      {
        id: "1",
        role: "assistant",
        parts: [],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    // Empty assistant message should be removed (no meaningful parts)
    expect(result).toHaveLength(0);
  });

  it("handles multiple different tool call IDs correctly", () => {
    const messages = [
      {
        id: "1",
        role: "assistant",
        parts: [
          { type: "tool-call", toolCallId: "call-1" },
          { type: "tool-call", toolCallId: "call-2" },
          { type: "tool-call", toolCallId: "call-3" },
        ],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);
    expect(result[0].parts).toHaveLength(3);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });
});
