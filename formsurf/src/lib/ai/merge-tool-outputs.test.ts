import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";

import { mergeToolOutputs } from "./merge-tool-outputs";

describe("mergeToolOutputs", () => {
  it("appends user messages without merging", () => {
    const stored: UIMessage[] = [
      { id: "1", role: "user", parts: [{ type: "text", text: "hello" }] },
    ];
    const incoming: UIMessage = {
      id: "2",
      role: "user",
      parts: [{ type: "text", text: "world" }],
    };

    const result = mergeToolOutputs(stored, incoming);

    expect(result.messages).toHaveLength(2);
    expect(result.mergedMessage).toBeNull();
    expect(result.mergedIndex).toBeNull();
  });

  it("appends assistant messages without tool outputs", () => {
    const stored: UIMessage[] = [
      { id: "1", role: "user", parts: [{ type: "text", text: "hello" }] },
    ];
    const incoming: UIMessage = {
      id: "2",
      role: "assistant",
      parts: [{ type: "text", text: "hi there" }],
    };

    const result = mergeToolOutputs(stored, incoming);

    expect(result.messages).toHaveLength(2);
    expect(result.mergedMessage).toBeNull();
  });

  it("merges tool outputs into existing assistant message", () => {
    const toolCallId = "call-123";
    const stored: UIMessage[] = [
      { id: "1", role: "user", parts: [{ type: "text", text: "hello" }] },
      {
        id: "2",
        role: "assistant",
        parts: [
          { type: "text", text: "Let me help" },
          {
            type: "tool-invocation",
            toolCallId,
            toolName: "editField",
            args: { field: "name", value: "test" },
            state: "call",
          },
        ],
      },
    ];

    // Client sends back the same message with output added
    const incoming: UIMessage = {
      id: "2", // Same ID as stored assistant message
      role: "assistant",
      parts: [
        { type: "text", text: "Let me help" },
        {
          type: "tool-invocation",
          toolCallId,
          toolName: "editField",
          args: { field: "name", value: "test" },
          state: "output-available",
          output: { success: true },
        },
      ],
    };

    const result = mergeToolOutputs(stored, incoming);

    // Should have same message count (merged, not appended)
    expect(result.messages).toHaveLength(2);
    expect(result.mergedMessage).not.toBeNull();
    expect(result.mergedIndex).toBe(1);

    // The merged message should have the output
    const mergedAssistant = result.messages[1];
    expect(mergedAssistant.id).toBe("2");

    const toolPart = mergedAssistant.parts.find(
      (p) => p.type === "tool-invocation",
    ) as { output?: unknown; state?: string };

    expect(toolPart.output).toEqual({ success: true });
    expect(toolPart.state).toBe("output-available");
  });

  it("appends when no matching message ID found", () => {
    const stored: UIMessage[] = [
      { id: "1", role: "user", parts: [{ type: "text", text: "hello" }] },
    ];

    // Different ID, no match
    const incoming: UIMessage = {
      id: "99",
      role: "assistant",
      parts: [
        {
          type: "tool-invocation",
          toolCallId: "call-123",
          toolName: "editField",
          args: {},
          state: "output-available",
          output: { success: true },
        },
      ],
    };

    const result = mergeToolOutputs(stored, incoming);

    expect(result.messages).toHaveLength(2);
    expect(result.mergedMessage).toBeNull();
  });
});
