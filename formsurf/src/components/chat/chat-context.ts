"use client";

import type { useChat } from "@ai-sdk/react";
import { createContext, useContext } from "react";
import type { FormSurfUIMessage } from "@/lib/ai/types";

/** Context value shared by both ChatProvider and StandaloneChatProvider */
export type ChatContextValue = ReturnType<typeof useChat<FormSurfUIMessage>> & {
  suggestions?: string[];
  conversationId: string;
};

export const ChatContext = createContext<ChatContextValue | null>(null);

/**
 * Hook to access chat context (works with both form and standalone providers).
 */
export function useChatContext(): ChatContextValue {
  const context = useContext(ChatContext);

  if (!context) {
    throw new Error(
      "useChatContext must be used within a ChatProvider or StandaloneChatProvider",
    );
  }

  return context;
}
