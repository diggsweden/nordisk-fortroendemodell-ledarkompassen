import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildToolResultParts,
  type PendingToolCall,
  type ToolResult,
} from "./message-builder.ts";

describe("buildToolResultParts", () => {
  it("builds parts from matching tool calls and results", () => {
    const toolCalls: PendingToolCall[] = [
      {
        name: "editFields",
        arguments: { fieldId: "name", value: "Alice" },
        toolCallId: "tc-1",
      },
    ];
    const toolResults: ToolResult[] = [
      {
        toolCallId: "tc-1",
        toolName: "editFields",
        result: { success: true },
        success: true,
      },
    ];

    const parts = buildToolResultParts(toolCalls, toolResults);

    assert.equal(parts.length, 1);
    // biome-ignore lint/style/noNonNullAssertion: assertion is ok given line above.
    const part = parts[0]!;
    assert.equal(part.type, "tool-editFields");
    assert.equal(part.toolCallId, "tc-1");
    assert.equal(part.state, "output-available");
    assert.deepEqual(part.input, { fieldId: "name", value: "Alice" });
    assert.deepEqual(part.output, { success: true });
  });

  it("handles multiple tool calls", () => {
    const toolCalls: PendingToolCall[] = [
      {
        name: "editFields",
        arguments: { fieldId: "name", value: "Alice" },
        toolCallId: "tc-1",
      },
      {
        name: "highlightFields",
        arguments: { fieldId: "email" },
        toolCallId: "tc-2",
      },
    ];
    const toolResults: ToolResult[] = [
      {
        toolCallId: "tc-1",
        toolName: "editFields",
        result: "ok",
        success: true,
      },
      {
        toolCallId: "tc-2",
        toolName: "highlightFields",
        result: "highlighted",
        success: true,
      },
    ];

    const parts = buildToolResultParts(toolCalls, toolResults);

    assert.equal(parts.length, 2);
    // biome-ignore lint/style/noNonNullAssertion: assertion is ok given above.
    const first = parts[0]!;
    // biome-ignore lint/style/noNonNullAssertion: assertion is ok given above.
    const second = parts[1]!;
    assert.equal(first.type, "tool-editFields");
    assert.equal(first.output, "ok");
    assert.equal(second.type, "tool-highlightFields");
    assert.equal(second.output, "highlighted");
  });

  it("uses null output when result is missing for a tool call", () => {
    const toolCalls: PendingToolCall[] = [
      {
        name: "editFields",
        arguments: { fieldId: "name" },
        toolCallId: "tc-missing",
      },
    ];
    const toolResults: ToolResult[] = [];

    const parts = buildToolResultParts(toolCalls, toolResults);

    assert.equal(parts.length, 1);
    // biome-ignore lint/style/noNonNullAssertion: assertion is ok given the above.
    assert.equal(parts[0]!.output, null);
  });

  it("returns empty array for empty inputs", () => {
    const parts = buildToolResultParts([], []);
    assert.deepEqual(parts, []);
  });

  it("preserves input arguments on the part", () => {
    const args = { fieldId: "companyName", value: "Acme Corp", extra: 42 };
    const toolCalls: PendingToolCall[] = [
      { name: "editFields", arguments: args, toolCallId: "tc-3" },
    ];
    const toolResults: ToolResult[] = [
      {
        toolCallId: "tc-3",
        toolName: "editFields",
        result: null,
        success: true,
      },
    ];

    const parts = buildToolResultParts(toolCalls, toolResults);

    // biome-ignore lint/style/noNonNullAssertion: who cares.
    assert.deepEqual(parts[0]!.input, args);
  });
});
