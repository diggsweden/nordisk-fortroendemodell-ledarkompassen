import type { UIMessage } from "ai";

type PartWithToolCallId = {
  type?: string;
  toolCallId?: string;
};

/**
 * Detect duplicate tool call parts across the entire message array.
 *
 * NOTE: This function now only DETECTS duplicates and logs a warning.
 * It returns the original messages UNCHANGED.
 *
 * Previously, Mistral API rejected messages with duplicate tool call IDs,
 * and this function removed them. With our simplified message flow (server
 * stores history, client sends single message), duplicates should not occur.
 *
 * This function remains as a canary to detect if duplicates ever appear.
 * If we never see the warning in production, this file can be deleted.
 *
 * Duplicate scenarios that were previously handled:
 * 1. Duplicate tool-call parts within a single assistant message
 * 2. Both tool-call AND tool-result with same ID in same message (SDK merging bug)
 * 3. Same tool call ID appearing in multiple assistant messages (SDK streaming bug)
 */
export function deduplicateToolCallParts(messages: UIMessage[]): UIMessage[] {
  // Collect all tool call IDs and detect duplicates
  const toolCallIdToLocations = new Map<
    string,
    Array<{ messageIndex: number; partIndex: number; type: string }>
  >();

  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    if (message.role !== "assistant") continue;

    for (let j = 0; j < message.parts.length; j++) {
      const part = message.parts[j];
      const toolCallId = (part as PartWithToolCallId).toolCallId;
      if (!toolCallId) continue;

      const locations = toolCallIdToLocations.get(toolCallId) ?? [];
      locations.push({
        messageIndex: i,
        partIndex: j,
        type: (part as PartWithToolCallId).type ?? "unknown",
      });
      toolCallIdToLocations.set(toolCallId, locations);
    }
  }

  // Find duplicates (any toolCallId appearing more than once)
  const duplicates: Array<{
    toolCallId: string;
    locations: Array<{ messageIndex: number; partIndex: number; type: string }>;
  }> = [];

  for (const [toolCallId, locations] of toolCallIdToLocations) {
    if (locations.length > 1) {
      duplicates.push({ toolCallId, locations });
    }
  }

  // Log warning if duplicates found - this shouldn't happen with simplified flow
  if (duplicates.length > 0) {
    console.warn(
      "[deduplicateToolCallParts] UNEXPECTED: Found duplicate tool call IDs.",
      "This should not happen with server-side message storage.",
      {
        messageCount: messages.length,
        duplicateCount: duplicates.length,
        duplicates: duplicates.map((d) => ({
          toolCallId: d.toolCallId.slice(0, 16),
          occurrences: d.locations.length,
          types: d.locations.map((l) => l.type),
        })),
      },
    );
  }

  // Return original messages unchanged - let Mistral fail loudly if needed
  return messages;
}
