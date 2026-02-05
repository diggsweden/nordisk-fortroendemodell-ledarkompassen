import type { UIMessage, UIMessagePart } from "ai";

type ToolOutput = {
  output?: unknown;
  state?: string;
  errorText?: string;
};

function isToolInvocationPart(
  part: UIMessagePart,
): part is UIMessagePart & { type: "tool-invocation"; toolCallId: string } {
  return (
    typeof part === "object" &&
    part !== null &&
    "type" in part &&
    part.type === "tool-invocation" &&
    "toolCallId" in part
  );
}

function getToolOutput(part: UIMessagePart): ToolOutput | null {
  if (!isToolInvocationPart(part)) return null;

  const toolPart = part as UIMessagePart & ToolOutput;
  if (
    toolPart.output !== undefined ||
    toolPart.state !== undefined ||
    toolPart.errorText !== undefined
  ) {
    return {
      output: toolPart.output,
      state: toolPart.state,
      errorText: toolPart.errorText,
    };
  }
  return null;
}

export type MergeResult = {
  messages: UIMessage[];
  /** If a merge occurred, the updated message that needs to be persisted */
  mergedMessage: UIMessage | null;
  /** Index of the merged message in storage (for update operations) */
  mergedIndex: number | null;
};

/**
 * Merge an incoming message with stored messages by updating tool parts in place.
 *
 * When the client calls `addToolOutput`, it updates the existing tool-call part
 * with `output` and `state`. The client then sends this updated message back.
 * If the server already has the message stored (with just the tool-call, no output),
 * we need to merge rather than append to avoid duplicate tool-call IDs.
 *
 * This function:
 * 1. Finds if incoming message ID matches a stored message
 * 2. If match found, merges tool parts (updates with outputs from incoming)
 * 3. Returns merged messages array and info about what was merged
 */
export function mergeToolOutputs(
  storedMessages: UIMessage[],
  incomingMessage: UIMessage,
): MergeResult {
  // Only merge assistant messages with tool parts
  if (incomingMessage.role !== "assistant") {
    return {
      messages: [...storedMessages, incomingMessage],
      mergedMessage: null,
      mergedIndex: null,
    };
  }

  // Build a map of incoming tool outputs by toolCallId
  const toolOutputMap = new Map<string, ToolOutput>();

  for (const part of incomingMessage.parts) {
    if (!isToolInvocationPart(part)) continue;
    const output = getToolOutput(part);
    if (
      output &&
      (output.output !== undefined || output.state || output.errorText)
    ) {
      toolOutputMap.set(part.toolCallId, output);
    }
  }

  // No tool outputs to merge - just append
  if (toolOutputMap.size === 0) {
    return {
      messages: [...storedMessages, incomingMessage],
      mergedMessage: null,
      mergedIndex: null,
    };
  }

  // Find matching stored message by ID
  const matchingIndex = storedMessages.findIndex(
    (msg) => msg.id === incomingMessage.id,
  );

  if (matchingIndex === -1) {
    // No match - just append
    return {
      messages: [...storedMessages, incomingMessage],
      mergedMessage: null,
      mergedIndex: null,
    };
  }

  const storedMessage = storedMessages[matchingIndex];

  // Merge: update stored tool parts with outputs from incoming
  const mergedParts = storedMessage.parts.map((part): UIMessagePart => {
    if (!isToolInvocationPart(part)) return part;

    const update = toolOutputMap.get(part.toolCallId);
    if (!update) return part;

    // Spread the update properties onto the tool part
    return {
      ...part,
      output: update.output,
      state: update.state,
      errorText: update.errorText,
    } as UIMessagePart;
  });

  // Create merged message
  const mergedMessage: UIMessage = {
    ...storedMessage,
    parts: mergedParts,
  };

  // Replace the stored message with merged version
  const result = [...storedMessages];
  result[matchingIndex] = mergedMessage;

  return {
    messages: result,
    mergedMessage,
    mergedIndex: matchingIndex,
  };
}
