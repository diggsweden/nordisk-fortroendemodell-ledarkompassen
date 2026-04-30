// =============================================================================
// Message Builder
// =============================================================================

/**
 * Pending tool call that may need to be forwarded to the client.
 */
export type PendingToolCall = {
  name: string;
  arguments: Record<string, unknown>;
  toolCallId: string;
};

/**
 * Tool result from RPC execution.
 */
export type ToolResult = {
  toolCallId: string;
  toolName: string;
  result: unknown;
  success: boolean;
};

/**
 * A single part in a UIMessage parts array.
 */
export type ToolResultPart = {
  type: string;
  toolCallId: string;
  state: "output-available";
  input: Record<string, unknown>;
  output: unknown;
};

/**
 * Build ToolUIPart format parts for resubmission with tool results.
 */
export function buildToolResultParts(
  toolCalls: PendingToolCall[],
  toolResults: ToolResult[],
): ToolResultPart[] {
  const resultMap = new Map(toolResults.map((tr) => [tr.toolCallId, tr]));

  return toolCalls.map((tc) => {
    const result = resultMap.get(tc.toolCallId);
    return {
      type: `tool-${tc.name}` as const,
      toolCallId: tc.toolCallId,
      state: "output-available" as const,
      input: tc.arguments,
      output: result?.result ?? null,
    };
  });
}
