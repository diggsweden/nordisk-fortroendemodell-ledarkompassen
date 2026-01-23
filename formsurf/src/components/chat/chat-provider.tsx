"use client";

/**
 * ChatProvider - React context wrapping Vercel AI SDK's useChat().
 *
 * Provides chat state to children and handles AI tool call execution
 * by routing to field handlers via useClientTools.
 */

import {
  createContext,
  useContext,
  useCallback,
  type ReactNode,
} from "react";
import { useChat, type UIMessage } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import { useFormContext } from "react-hook-form";

import { useClientTools } from "@/hooks/use-client-tools";
import { useFieldHandlers } from "@/hooks/use-field-handlers";

import type { FieldState, FieldValue } from "@/hooks/types";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import type { FormSurfTools } from "@/lib/effect/services/tools";

/** Static transport - created once, reused across renders */
const chatTransport = new DefaultChatTransport({ api: "/api/chat" });

/**
 * Tool result types from AI tool execution.
 */
// type EditSuggestionResult = {
//   action: "editSuggestion";
//   fieldName: string;
//   suggestedValue: FieldValue;
//   reasoning: string;
// };

// type HighlightResult = {
//   action: "highlight";
//   fieldName: string;
//   message: string;
// };

// type NavigateResult = {
//   action: "navigate";
//   step: number;
//   direction: "next" | "previous" | "goto";
// };

// type ToolResult = EditSuggestionResult | HighlightResult | NavigateResult;

/** Context value - useChat return type with curried sendMessage */
type ChatContextValue = Omit<ReturnType<typeof useChat<FormSurfUIMessage>>, "sendMessage"> & {
  /** Send a message with form context included */
  sendMessage: (text: string) => Promise<void>;
};

const ChatContext = createContext<ChatContextValue | null>(null);

type ChatProviderProps = {
  /** Form ID for context */
  formId: string;
  /** Current locale */
  locale: string;
  /** Children components */
  children: ReactNode;
};

/**
 * Extract text content from a UIMessage.
 */
function getMessageText(message: UIMessage): string {
  return message.parts
    .filter(
      (part): part is { type: "text"; text: string } => part.type === "text",
    )
    .map((part) => part.text)
    .join("");
}

/**
 * Provider that wraps useChat() and exposes chat functionality via context.
 *
 * Processes tool invocations from messages and routes them to field handlers:
 * - editSuggestion -> suggestEdit()
 * - highlight -> highlight()
 * - navigate -> navigateForm()
 */
export function ChatProvider({ formId, locale, children }: ChatProviderProps) {
  const { highlightField, suggestEdit, navigateForm } = useClientTools();
  const { getAllMetadata, getAllFieldIds } = useFieldHandlers();
  const { getValues } = useFormContext();

  // Build field state for API request body
  const getFieldState = useCallback((): Record<string, FieldState> => {
    const metadata = getAllMetadata();
    const formValues = getValues(undefined, { dirtyFields: true });
    const fieldIds = getAllFieldIds();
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
  }, [getAllMetadata, getAllFieldIds, getValues]);

  const {
    sendMessage: chatSendMessage,
    addToolOutput,
    ...chat
  } = useChat<FormSurfUIMessage>({
    transport: chatTransport,
    async onToolCall({ toolCall }) {
      if (toolCall.dynamic) {
        return;
      }

      // Execute the appropriate client-side action
      switch (toolCall.toolName) {
        case "editField": {
          const {
            input: {
              fieldName,
              reasoning,
              suggestedValue,
            }
            // https://github.com/vercel/ai/issues/10995
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
          } = toolCall as any as FormSurfTools["editField"];
          suggestEdit.current(fieldName, suggestedValue, reasoning);
          await addToolOutput({
            tool: toolCall.toolName,
            toolCallId: toolCall.toolCallId,
            // errorText: undefined,
            // state: "output-available",
            output: {
              fieldName,
              suggestedValue,
              reasoning,
            }
          });
          break;
        }

        case "highlightField": {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { input: { fieldName } } = toolCall as any as FormSurfTools["highlightField"];
          highlightField.current(fieldName);
          await addToolOutput({
            tool: toolCall.toolName,
            toolCallId: toolCall.toolCallId,
            // errorText: undefined,
            // state: "output-available",
            output: { fieldName },
          });
          break;
        }

        case "navigateForm": {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { input: { direction, step } } = toolCall as any as FormSurfTools["navigateForm"];
          if (direction === "goto") {
            navigateForm.current("goto", step);
          } else {
            navigateForm.current(direction === "next" ? "next" : "previous");
          }
          await addToolOutput({
            tool: toolCall.toolName,
            toolCallId: toolCall.toolCallId,
            // errorText: undefined,
            // state: "output-available",
            output: { direction, step },
          });
          break;
        }
      }
    },
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  });

  // Curried sendMessage - adds form context to each message
  const sendMessage = useCallback(
    (text: string) =>
      chatSendMessage(
        { text },
        {
          body: {
            formId,
            locale,
            fieldState: getFieldState(),
          },
        },
      ),
    [chatSendMessage, formId, locale, getFieldState],
  );

  const value: ChatContextValue = {
    ...chat,
    addToolOutput,
    sendMessage,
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

// Re-export utilities for message rendering
export { getMessageText };
