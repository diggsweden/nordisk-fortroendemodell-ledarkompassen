import type { ToolUIPart, UIMessagePart } from "ai";
import type { FormSurfTools } from "../effect/services/ToolRegistry";
import { ValidatedMessages } from "../effect/services/types";
import type { FormSurfDataParts, FormSurfUIMessage } from "./types";

type FormSurfPart = FormSurfUIMessage["parts"][number];

function isToolInvocationPart(
  part: UIMessagePart<FormSurfDataParts, FormSurfTools>,
): part is ToolUIPart<FormSurfTools> {
  return (
    typeof part === "object" &&
    part !== null &&
    "type" in part &&
    part.type.startsWith("tool-") &&
    "toolCallId" in part
  );
}

export type MergeResult = {
  messages: ValidatedMessages;
  /** If a merge occurred, the updated message that needs to be persisted */
  mergedMessage: FormSurfUIMessage | null;
  /** Index of the merged message in storage (for update operations) */
  mergedIndex: number | null;
};

/**
 * Merge an incoming message with validated stored messages by updating tool parts in place.
 *
 * When the client calls `addToolOutput`, it updates the existing tool-call part
 * with `output` and `state`. The client then sends this updated message back.
 * If the server already has the message stored (with just the tool-call, no output),
 * we need to merge rather than append to avoid duplicate tool-call IDs.
 *
 * Accepts ValidatedMessages (from storage) and a single incoming message
 * (already validated by guardrails). Returns ValidatedMessages — merging
 * two validated sources preserves the validation guarantee.
 *
 * This function:
 * 1. Finds if incoming message ID matches a stored message
 * 2. If match found, merges tool parts (updates with outputs from incoming)
 * 3. Returns merged messages array and info about what was merged
 */
export function mergeToolOutputs(
  stored: ValidatedMessages,
  incomingMessage: FormSurfUIMessage,
): MergeResult {
  const storedMessages = stored.messages;

  // Only merge assistant messages with tool parts
  if (incomingMessage.role !== "assistant") {
    return {
      messages: new ValidatedMessages({
        messages: [...storedMessages, incomingMessage],
      }),
      mergedMessage: null,
      mergedIndex: null,
    };
  }

  // Build a map of incoming tool parts (with outputs) by toolCallId
  const toolOutputMap = new Map<string, ToolUIPart<FormSurfTools>>();

  for (const part of incomingMessage.parts) {
    if (isToolInvocationPart(part)) {
      if ("output" in part || "errorText" in part || "state" in part) {
        toolOutputMap.set(part.toolCallId, part);
      }
    }
  }

  // No tool outputs to merge - just append
  if (toolOutputMap.size === 0) {
    return {
      messages: new ValidatedMessages({
        messages: [...storedMessages, incomingMessage],
      }),
      mergedMessage: null,
      mergedIndex: null,
    };
  }

  // Find the stored message that contains parts with matching toolCallIds
  const result = [...storedMessages];
  let mergedMessage: FormSurfUIMessage | null = null;
  let mergedIndex: number | null = null;

  for (let i = 0; i < result.length; i++) {
    const msg = result[i];
    if (msg.role !== "assistant") continue;

    // Check if this message has any parts we need to update
    let hasUpdates = false;
    const updatedParts = msg.parts.map((part): FormSurfPart => {
      if (!isToolInvocationPart(part)) return part;

      const update = toolOutputMap.get(part.toolCallId);
      if (!update) return part;

      hasUpdates = true;
      return update;
    });

    if (hasUpdates) {
      const updated: FormSurfUIMessage = {
        ...msg,
        parts: updatedParts,
      };
      result[i] = updated;
      mergedMessage = updated;
      mergedIndex = i;
      // Tool calls from a single response are in one message, so we can break
      break;
    }
  }

  // No matching tool calls found - just append
  if (mergedMessage === null) {
    return {
      messages: new ValidatedMessages({
        messages: [...storedMessages, incomingMessage],
      }),
      mergedMessage: null,
      mergedIndex: null,
    };
  }

  return {
    messages: new ValidatedMessages({ messages: result }),
    mergedMessage,
    mergedIndex,
  };
}
