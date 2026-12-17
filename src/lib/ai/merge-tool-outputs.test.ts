import { describe, expect, it } from "vitest";

import { ValidatedMessages } from "../effect/services/types";
import { mergeToolOutputs } from "./merge-tool-outputs";
import type { FormSurfUIMessage } from "./types";

/** Helper to wrap test messages in ValidatedMessages */
const vm = (messages: FormSurfUIMessage[]) =>
  new ValidatedMessages({ messages });

describe("mergeToolOutputs", () => {
  it("appends user messages without merging", () => {
    const stored = vm([
      { id: "1", role: "user", parts: [{ type: "text", text: "hello" }] },
    ] as FormSurfUIMessage[]);
    const incoming = {
      id: "2",
      role: "user",
      parts: [{ type: "text", text: "world" }],
    } as FormSurfUIMessage;

    const result = mergeToolOutputs(stored, incoming);

    expect(result.messages.messages).toHaveLength(2);
    expect(result.mergedMessage).toBeNull();
    expect(result.mergedIndex).toBeNull();
  });

  it("appends assistant messages without tool outputs", () => {
    const stored = vm([
      { id: "1", role: "user", parts: [{ type: "text", text: "hello" }] },
    ] as FormSurfUIMessage[]);
    const incoming = {
      id: "2",
      role: "assistant",
      parts: [{ type: "text", text: "hi there" }],
    } as FormSurfUIMessage;

    const result = mergeToolOutputs(stored, incoming);

    expect(result.messages.messages).toHaveLength(2);
    expect(result.mergedMessage).toBeNull();
  });

  it("merges tool outputs into existing assistant message", () => {
    const toolCallId = "call-123";
    const stored = vm([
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
    ] as FormSurfUIMessage[]);

    // Client sends back the same message with output added
    const incoming = {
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
    } as FormSurfUIMessage;

    const result = mergeToolOutputs(stored, incoming);

    // Should have same message count (merged, not appended)
    expect(result.messages.messages).toHaveLength(2);
    expect(result.mergedMessage).not.toBeNull();
    expect(result.mergedIndex).toBe(1);

    // The merged message should have the output
    const mergedAssistant = result.messages.messages[1];
    expect(mergedAssistant.id).toBe("2");

    const toolPart = mergedAssistant.parts.find(
      (p: { type: string }) => p.type === "tool-invocation",
    ) as { output?: unknown; state?: string };

    expect(toolPart.output).toEqual({ success: true });
    expect(toolPart.state).toBe("output-available");
  });

  it("appends when no matching message ID found", () => {
    const stored = vm([
      { id: "1", role: "user", parts: [{ type: "text", text: "hello" }] },
    ] as FormSurfUIMessage[]);

    // Different ID, no match
    const incoming = {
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
    } as unknown as FormSurfUIMessage;

    const result = mergeToolOutputs(stored, incoming);

    expect(result.messages.messages).toHaveLength(2);
    expect(result.mergedMessage).toBeNull();
  });
});
