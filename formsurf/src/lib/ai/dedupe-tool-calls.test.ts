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

/**
 * Tests for the deduplicateToolCallParts function.
 *
 * NOTE: This function now only DETECTS duplicates and logs a warning.
 * It returns the original messages UNCHANGED.
 *
 * These tests verify:
 * 1. Messages are never modified (always returned unchanged)
 * 2. Warning is logged when duplicates are detected
 * 3. No warning when no duplicates
 */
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
    expect(result).toBe(messages); // Same reference - unchanged
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it("returns messages unchanged but logs warning when duplicate within single message", () => {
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

    // Messages returned unchanged
    expect(result).toBe(messages);
    expect(result[0].parts).toHaveLength(2);

    // But warning was logged
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining("UNEXPECTED"),
      expect.stringContaining("duplicate"),
      expect.objectContaining({
        duplicateCount: 1,
      }),
    );
  });

  it("returns messages unchanged but logs warning when same ID in tool-call AND tool-result", () => {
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

    // Messages returned unchanged
    expect(result).toBe(messages);
    expect(result[0].parts).toHaveLength(2);

    // Warning logged for duplicate toolCallId
    expect(consoleWarnSpy).toHaveBeenCalled();
  });

  it("returns messages unchanged but logs warning for cross-message duplicates", () => {
    const messages = [
      {
        id: "msg-1",
        role: "assistant",
        parts: [{ type: "tool-call", toolCallId: "call-1" }],
      },
      {
        id: "msg-2",
        role: "assistant",
        parts: [{ type: "tool-call", toolCallId: "call-1" }],
      },
    ] as TestMessage[];

    const result = deduplicateToolCallParts(messages as never);

    // Messages returned unchanged
    expect(result).toBe(messages);
    expect(result).toHaveLength(2);

    // Warning logged
    expect(consoleWarnSpy).toHaveBeenCalled();
  });

  it("leaves non-assistant messages unchanged and does not log", () => {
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
    expect(result).toBe(messages);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it("logs warning with details when duplicates are detected", () => {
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
      "[deduplicateToolCallParts] UNEXPECTED: Found duplicate tool call IDs.",
      expect.stringContaining("should not happen"),
      expect.objectContaining({
        messageCount: 1,
        duplicateCount: 2,
      }),
    );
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
    expect(result).toBe(messages);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it("handles multiple different tool call IDs correctly without logging", () => {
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
    expect(result).toBe(messages);
    expect(result[0].parts).toHaveLength(3);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it("preserves all parts including text when detecting duplicates", () => {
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

    // All parts preserved
    expect(result[0].parts).toHaveLength(3);
    expect(result[0].parts[0]).toEqual({ type: "text", text: "Hello" });

    // But warning logged
    expect(consoleWarnSpy).toHaveBeenCalled();
  });
});
