"use client";

/**
 * useLiveKitMessageSync - Syncs LiveKit voice transcripts to AI SDK chat state.
 *
 * Bridges messages from LiveKit's useSessionMessages() to Vercel AI SDK's useChat()
 * by converting ReceivedMessage[] to UIMessage[] format.
 *
 * Uses a "livekit-" prefix for message IDs to:
 * - Enable easy deduplication
 * - Track message origin (voice vs text)
 * - Allow UI filtering if needed
 */

import type { ReceivedMessage } from "@livekit/components-react";
import {
  useSessionContext,
  useSessionMessages,
} from "@livekit/components-react";
import { useEffect, useRef } from "react";
import type { FormSurfUIMessage } from "@/lib/ai/types";

/** Prefix for LiveKit-originated message IDs */
const LIVEKIT_MESSAGE_PREFIX = "livekit-";

/**
 * Check if a message ID originated from LiveKit
 */
export function isLiveKitMessage(messageId: string): boolean {
  return messageId.startsWith(LIVEKIT_MESSAGE_PREFIX);
}

/**
 * Convert a LiveKit ReceivedMessage to AI SDK UIMessage format
 */
function convertToAIMessage(message: ReceivedMessage): FormSurfUIMessage {
  const isLocal = message.from?.isLocal ?? false;

  return {
    id: `${LIVEKIT_MESSAGE_PREFIX}${message.id}`,
    role: isLocal ? "user" : "assistant",
    parts: [
      {
        type: "text",
        text: message.message,
      },
    ],
  };
}

type UseLiveKitMessageSyncOptions = {
  /** Current AI SDK messages */
  messages: FormSurfUIMessage[];
  /** AI SDK setMessages function to update state */
  setMessages: (
    messages:
      | FormSurfUIMessage[]
      | ((messages: FormSurfUIMessage[]) => FormSurfUIMessage[]),
  ) => void;
  /** Whether sync is enabled (e.g., when voice mode is active) */
  enabled?: boolean;
};

/**
 * Hook that syncs LiveKit voice transcripts to AI SDK chat state.
 *
 * Must be used within a LiveKit session context (AgentSessionProvider).
 *
 * @example
 * ```tsx
 * const { messages, setMessages } = useFormChat();
 *
 * useLiveKitMessageSync({
 *   messages,
 *   setMessages,
 *   enabled: isVoiceModeActive,
 * });
 * ```
 */
export function useLiveKitMessageSync({
  messages,
  setMessages,
  enabled = true,
}: UseLiveKitMessageSyncOptions) {
  // Get session context for useSessionMessages
  const session = useSessionContext();

  // Get LiveKit session messages (includes voice transcripts + chat)
  const { messages: sessionMessages } = useSessionMessages(session);

  // Track last message content to detect updates
  const lastMessageContentRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (!enabled || !sessionMessages || sessionMessages.length === 0) {
      return;
    }

    // Build a map of existing LiveKit messages in AI SDK state by ID
    const existingLiveKitMessages = new Map<string, FormSurfUIMessage>();
    for (const m of messages) {
      if (isLiveKitMessage(m.id)) {
        existingLiveKitMessages.set(m.id, m);
      }
    }

    // Check for new or updated messages
    let hasChanges = false;
    const updatedMessages = new Map<string, FormSurfUIMessage>();

    for (const lkMessage of sessionMessages) {
      const prefixedId = `${LIVEKIT_MESSAGE_PREFIX}${lkMessage.id}`;
      const lastContent = lastMessageContentRef.current.get(prefixedId);
      const currentContent = lkMessage.message;

      // Check if this is a new message or if content has changed
      if (!existingLiveKitMessages.has(prefixedId)) {
        // New message
        updatedMessages.set(prefixedId, convertToAIMessage(lkMessage));
        lastMessageContentRef.current.set(prefixedId, currentContent);
        hasChanges = true;
      } else if (lastContent !== currentContent) {
        // Existing message with updated content
        updatedMessages.set(prefixedId, convertToAIMessage(lkMessage));
        lastMessageContentRef.current.set(prefixedId, currentContent);
        hasChanges = true;
      }
    }

    // Update state if we have changes
    if (hasChanges) {
      setMessages((prev) => {
        // Create a new array with updates applied
        const result: FormSurfUIMessage[] = [];

        // First, add all non-LiveKit messages unchanged
        for (const msg of prev) {
          if (!isLiveKitMessage(msg.id)) {
            result.push(msg);
          } else if (updatedMessages.has(msg.id)) {
            // Replace with updated version
            // biome-ignore lint/style/noNonNullAssertion: we know the message is in the map due to the if statement above
            result.push(updatedMessages.get(msg.id)!);
            updatedMessages.delete(msg.id);
          } else {
            // Keep existing LiveKit message
            result.push(msg);
          }
        }

        // Add any new messages that weren't in prev
        for (const newMsg of updatedMessages.values()) {
          result.push(newMsg);
        }

        return result;
      });
    }
  }, [sessionMessages, messages, setMessages, enabled]);

  return {
    /** LiveKit session messages (voice transcripts + chat) */
    liveKitMessages: sessionMessages,
  };
}

export { LIVEKIT_MESSAGE_PREFIX };
