"use client";

/**
 * ChatProvider - React context wrapping Vercel AI SDK's useChat().
 *
 * Provides chat state to children and handles AI tool call execution
 * by routing to client tool executors via the clientRegistry.
 */

import { useChat } from "@ai-sdk/react";
import {
  type ChatRequestOptions,
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
} from "react";
import { useFormContext } from "react-hook-form";

import type { FieldState, FieldValue } from "@/hooks/types";
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import { getClientToolExecutor } from "@/lib/ai/tools/clientRegistry";
import type { FormSurfUIMessage } from "@/lib/ai/types";

/** Context value - useChat return type with curried sendMessage */
type ChatContextValue = ReturnType<typeof useChat<FormSurfUIMessage>> & {
  suggestions?: string[];
  /** Current conversation ID from server */
  conversationId: string | null;
};

const ChatContext = createContext<ChatContextValue | null>(null);

type ChatProviderProps = {
  /** Form ID for context */
  formId: string;
  /** Current locale */
  locale: string;
  /** Children components */
  children: ReactNode;
  /** Suggestions to display in the chat widget */
  suggestions?: string[];
};

/** Server-side conversation state for context management */
type ConversationState = {
  conversationId: string | null;
  stateHash: string | null;
};

function addExtraBodyFields(
  requestOptions: ChatRequestOptions,
  formId: string,
  locale: string,
  fieldState: Record<string, FieldState>,
  conversationState: ConversationState,
) {
  const body: Record<string, unknown> =
    (requestOptions.body as Record<string, unknown> | undefined) ?? {};
  requestOptions.body = requestOptions.body ?? {};
  body.formId = formId;
  body.locale = locale;
  body.fieldState = fieldState;
  // Include conversation tracking fields if available
  if (conversationState.conversationId) {
    body.conversationId = conversationState.conversationId;
  }
  if (conversationState.stateHash) {
    body.stateHash = conversationState.stateHash;
  }
  return body;
}

/**
 * Provider that wraps useChat() and exposes chat functionality via context.
 *
 * Processes tool invocations from messages and routes them to client executors:
 * - Client tools (editFields, highlightFields, navigateForm) are executed via clientRegistry
 * - Server-only tools (searchKnowledge) are skipped - they execute server-side
 */
export function ChatProvider({
  formId,
  locale,
  children,
  suggestions,
}: ChatProviderProps) {
  const fieldHandlers = useFieldHandlers();
  const { getValues } = useFormContext();

  // Track server-side conversation state (using ref to avoid re-renders)
  const conversationStateRef = useRef<ConversationState>({
    conversationId: null,
    stateHash: null,
  });

  // Create transport with custom fetch to intercept response headers
  const chatTransport = useMemo(() => {
    const customFetch: typeof fetch = async (input, init) => {
      const response = await fetch(input, init);

      // Extract conversation management headers
      const conversationId = response.headers.get("X-Conversation-Id");
      const stateHash = response.headers.get("X-State-Hash");

      if (conversationId) {
        conversationStateRef.current.conversationId = conversationId;
      }
      if (stateHash) {
        conversationStateRef.current.stateHash = stateHash;
      }

      return response;
    };

    return new DefaultChatTransport({ api: "/api/chat", fetch: customFetch });
  }, []);

  // Build field state for API request body
  const getFieldState = useCallback((): Record<string, FieldState> => {
    const metadata = fieldHandlers.getAllMetadata();
    const formValues = getValues(undefined, { dirtyFields: true });
    const fieldIds = fieldHandlers.getAllFieldIds();
    const fieldState: Record<string, FieldState> = {};

    for (const fieldId of fieldIds) {
      const meta = metadata[fieldId];
      fieldState[fieldId] = {
        value: formValues[fieldId] as FieldValue,
        isHighlighted: meta.isHighlighted,
        editSuggestion: meta.editSuggestion,
      };
    }

    return fieldState;
  }, [fieldHandlers, getValues]);

  const { addToolOutput, sendMessage, regenerate, resumeStream, ...chat } =
    useChat<FormSurfUIMessage>({
      transport: chatTransport,
      async onToolCall({ toolCall }) {
        // Skip dynamic tools
        if (toolCall.dynamic) {
          return;
        }

        const executor = getClientToolExecutor(toolCall.toolName);
        if (!executor) {
          return;
        }

        try {
          // Get the executor from the registry and bind it with field handlers
          const boundExecutor = executor({
            getHandler: fieldHandlers.getHandler,
            getAllFieldIds: fieldHandlers.getAllFieldIds,
          });

          // Execute and get the output
          const output = boundExecutor(toolCall.input as never);

          void addToolOutput({
            tool: toolCall.toolName,
            toolCallId: toolCall.toolCallId,
            state: "output-available" as const,
            output,
          });
        } catch (error) {
          // Unexpected failure - tool couldn't execute at all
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

  const sendMessageBound = useCallback(
    (...args: Parameters<typeof sendMessage>) => {
      const [message, options] = args;
      const requestOptions: ChatRequestOptions = options ?? {};
      requestOptions.body = addExtraBodyFields(
        requestOptions,
        formId,
        locale,
        getFieldState(),
        conversationStateRef.current,
      );
      return sendMessage(message, requestOptions);
    },
    [sendMessage, getFieldState, formId, locale],
  );

  const regenerateBound = useCallback(
    (...args: Parameters<typeof regenerate>) => {
      const [options] = args;
      const requestOptions = options ?? {};
      requestOptions.body = addExtraBodyFields(
        requestOptions,
        formId,
        locale,
        getFieldState(),
        conversationStateRef.current,
      );
      return regenerate(requestOptions);
    },
    [regenerate, getFieldState, formId, locale],
  );

  const resumeStreamBound = useCallback(
    (...args: Parameters<typeof resumeStream>) => {
      const [options] = args;
      const requestOptions = options ?? {};
      requestOptions.body = addExtraBodyFields(
        requestOptions,
        formId,
        locale,
        getFieldState(),
        conversationStateRef.current,
      );
      return resumeStream(requestOptions);
    },
    [resumeStream, getFieldState, formId, locale],
  );

  const value: ChatContextValue = {
    ...chat,
    addToolOutput,
    sendMessage: sendMessageBound,
    regenerate: regenerateBound,
    resumeStream: resumeStreamBound,
    suggestions,
    conversationId: conversationStateRef.current.conversationId,
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

/**
 * Hook to access chat context.
 * Must be used within a ChatProvider.
 */
export function useFormChat(): ChatContextValue {
  const context = useContext(ChatContext);

  if (!context) {
    throw new Error("useFormChat must be used within a ChatProvider");
  }

  return context;
}
