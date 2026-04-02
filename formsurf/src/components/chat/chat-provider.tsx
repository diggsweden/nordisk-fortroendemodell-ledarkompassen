"use client";

/**
 * ChatProvider - Layout-level chat context.
 *
 * Lives in the root layout and never unmounts. Uses ChatModeContext to
 * reactively switch between "form" and "standalone" modes as the user
 * navigates between pages.
 *
 * In "form" mode: builds field state from the registered form context,
 * executes client-side tools (editFields, highlightFields, navigateForm).
 *
 * In "standalone" mode: sends empty field state, skips client tools,
 * tells the server to use the standalone system prompt.
 *
 * On mode transitions: stops any active stream and removes incomplete
 * assistant messages to avoid broken tool call state.
 */

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import { type ReactNode, useCallback, useEffect, useMemo, useRef } from "react";

import type { FieldState } from "@/hooks/types";
import { getClientToolExecutor } from "@/lib/ai/tools/clientRegistry";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import { ChatContext, type ChatContextValue } from "./chat-context";
import { useChatMode, useChatModeContext } from "./chat-mode";

type ChatProviderProps = {
  /** Form ID for AI config and knowledge base */
  formId: string;
  /** Current locale */
  locale: string;
  /** Children components */
  children: ReactNode;
  /** Suggestions for standalone mode */
  standaloneSuggestions?: string[];
  /** Suggestions for form mode */
  formSuggestions?: string[];
};

export function ChatProvider({
  formId,
  locale,
  children,
  standaloneSuggestions,
  formSuggestions,
}: ChatProviderProps) {
  const mode = useChatMode();
  const modeCtx = useChatModeContext();

  const conversationId = useMemo(() => crypto.randomUUID(), []);

  // Build field state from the registered form context (empty in standalone)
  const getFieldState = useCallback((): Record<string, FieldState> => {
    if (mode === "standalone") return {};
    const reg = modeCtx.getRegistration();
    if (!reg) return {};
    return reg.getFieldState();
  }, [mode, modeCtx]);

  // Keep refs for transport body injection — ensures auto-sends include all params
  const bodyRef = useRef({
    formId,
    locale,
    mode: mode as string,
    fieldState: {} as Record<string, FieldState>,
  });

  // Update ref on every render so transport always reads current values
  bodyRef.current = {
    formId,
    locale,
    mode,
    fieldState: getFieldState(),
  };

  // Transport created once, reads body from ref on every request (including auto-sends)
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        // Workaround for https://github.com/vercel/ai/issues/9256
        fetch: async (url, init) => {
          if (!init) return fetch(url);
          if (init.headers instanceof Headers) {
            init.headers.delete("user-agent");
          } else if (Array.isArray(init.headers)) {
            init.headers = init.headers.filter(
              ([key]) => key.toLowerCase() !== "user-agent",
            );
          } else if (init.headers) {
            delete init.headers["user-agent"];
          }
          return fetch(url, init);
        },
        prepareSendMessagesRequest: ({ id, messages, body, ...rest }) => {
          const lastMessage = messages[messages.length - 1];
          // Merge ref-based defaults with any per-request overrides
          const current = bodyRef.current;
          return {
            ...rest,
            body: {
              ...current,
              // Re-read fieldState at send time for freshest values
              fieldState: current.fieldState,
              ...body,
              id,
              message: lastMessage,
            },
          };
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bodyRef is stable, transport is created once
    [],
  );

  const {
    addToolOutput,
    sendMessage,
    regenerate,
    resumeStream,
    stop,
    setMessages,
    status,
    ...chat
  } = useChat<FormSurfUIMessage>({
    id: conversationId,
    transport,
    async onToolCall({ toolCall }) {
      // No client tools in standalone mode
      const reg = modeCtx.getRegistration();
      if (!reg) return;
      if (toolCall.dynamic) return;

      const executor = getClientToolExecutor(toolCall.toolName);
      if (!executor) return;

      try {
        const boundExecutor = executor({
          getHandler: reg.fieldHandlers.getHandler,
          getAllFieldIds: reg.fieldHandlers.getAllFieldIds,
        });

        const output = boundExecutor(toolCall.input as never);

        void addToolOutput({
          tool: toolCall.toolName,
          toolCallId: toolCall.toolCallId,
          state: "output-available" as const,
          output,
        });
      } catch (error) {
        void addToolOutput({
          tool: toolCall.toolName,
          toolCallId: toolCall.toolCallId,
          state: "output-error" as const,
          errorText: String(error),
        });
      }
    },
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  });

  // Register mode transition handler: stop stream + remove incomplete message
  useEffect(() => {
    modeCtx.onModeTransition.current = () => {
      // Stop any active streaming
      if (status === "streaming" || status === "submitted") {
        stop();
      }

      // Remove the last message if it's an incomplete assistant response
      setMessages((msgs) => {
        const last = msgs[msgs.length - 1];
        if (!last || last.role !== "assistant") return msgs;

        // Check if the message has meaningful content
        const hasContent = last.parts.some(
          (p) => p.type === "text" && p.text.trim().length > 0,
        );
        if (!hasContent) {
          return msgs.slice(0, -1);
        }
        return msgs;
      });
    };

    return () => {
      modeCtx.onModeTransition.current = null;
    };
  }, [modeCtx, status, stop, setMessages]);

  const suggestions = mode === "form" ? formSuggestions : standaloneSuggestions;

  const value: ChatContextValue = {
    ...chat,
    stop,
    setMessages,
    status,
    addToolOutput,
    sendMessage,
    regenerate,
    resumeStream,
    suggestions,
    conversationId,
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
