import type { UIMessage } from "ai";

type PartWithToolCallId = {
  type?: string;
  toolCallId?: string;
};

/**
 * Deduplicate tool call parts across the entire message array.
 * Mistral API rejects messages with duplicate tool call IDs.
 *
 * This handles three scenarios:
 * 1. Duplicate tool-call parts within a single assistant message
 * 2. Both tool-call AND tool-result with same ID in same message (SDK merging bug)
 * 3. Same tool call ID appearing in multiple assistant messages (SDK streaming bug)
 *
 * For cross-message duplicates, we keep the message with an ID and remove
 * the one without (the SDK sometimes creates a partial message without ID).
 *
 * Returns the messages unchanged if no duplicates found.
 */
export function deduplicateToolCallParts(messages: UIMessage[]): UIMessage[] {
  // First pass: collect all tool call IDs across all assistant messages
  // Track which message index has each tool call, preferring messages with IDs
  const toolCallToMessageIndex = new Map<
    string,
    { index: number; hasId: boolean }
  >();

  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    if (message.role !== "assistant") continue;

    for (const part of message.parts) {
      const toolCallId = (part as PartWithToolCallId).toolCallId;
      if (!toolCallId) continue;

      const existing = toolCallToMessageIndex.get(toolCallId);
      const hasId = Boolean(message.id);

      if (!existing) {
        toolCallToMessageIndex.set(toolCallId, { index: i, hasId });
      } else if (!existing.hasId && hasId) {
        // Prefer the message with an ID
        toolCallToMessageIndex.set(toolCallId, { index: i, hasId });
      }
    }
  }

  // Second pass: filter out duplicate tool calls
  let duplicateCount = 0;
  const globalSeenToolCallIds = new Set<string>();

  const result = messages
    .map((message, messageIndex) => {
      if (message.role !== "assistant") {
        return message;
      }

      // Track seen tool call IDs within this message
      const seenInMessage = new Set<string>();
      const uniqueParts = message.parts.filter((part) => {
        const toolCallId = (part as PartWithToolCallId).toolCallId;
        if (!toolCallId) {
          return true; // Keep non-tool-call parts
        }

        // Check for within-message duplicate
        if (seenInMessage.has(toolCallId)) {
          duplicateCount++;
          return false;
        }
        seenInMessage.add(toolCallId);

        // Check for cross-message duplicate
        const owner = toolCallToMessageIndex.get(toolCallId);
        if (owner && owner.index !== messageIndex) {
          duplicateCount++;
          return false;
        }

        // Check if we've already seen this tool call globally
        if (globalSeenToolCallIds.has(toolCallId)) {
          duplicateCount++;
          return false;
        }
        globalSeenToolCallIds.add(toolCallId);

        return true;
      });

      return uniqueParts.length === message.parts.length
        ? message
        : { ...message, parts: uniqueParts };
    })
    // Remove assistant messages that now have no meaningful content
    .filter((message) => {
      if (message.role !== "assistant") return true;

      // Keep if there are any non-step-start parts
      const hasMeaningfulParts = message.parts.some(
        (p) => (p as PartWithToolCallId).type !== "step-start",
      );

      if (!hasMeaningfulParts) {
        duplicateCount++;
        return false;
      }
      return true;
    });

  if (duplicateCount > 0) {
    console.warn(
      `[deduplicateToolCallParts] Removed ${duplicateCount} duplicate tool call parts/messages`,
    );
  }

  return result;
}
