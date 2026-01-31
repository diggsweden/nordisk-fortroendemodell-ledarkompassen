"use client";

/**
 * ChatProvider - React context wrapping Vercel AI SDK's useChat().
 *
 * Provides chat state to children and handles AI tool call execution
 * by routing to field handlers via useClientTools.
 */

import { useChat } from "@ai-sdk/react";
import {
  type ChatRequestOptions,
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import { createContext, type ReactNode, useCallback, useContext } from "react";
import { useFormContext } from "react-hook-form";
import type { FieldState, FieldValue } from "@/hooks/types";
import { useClientTools } from "@/hooks/use-client-tools";
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import type { FormSurfTools } from "@/lib/effect/services/ToolRegistry";

/** Static transport - created once, reused across renders */
const chatTransport = new DefaultChatTransport({ api: "/api/chat" });

/** Context value - useChat return type with curried sendMessage */
type ChatContextValue = ReturnType<typeof useChat<FormSurfUIMessage>> & {
  suggestions?: string[];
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

/**
 * Provider that wraps useChat() and exposes chat functionality via context.
 *
 * Processes tool invocations from messages and routes them to field handlers:
 * - editFields -> suggestEdit() for each edit (batch)
 * - highlightFields -> highlightField() for each highlight (batch)
 * - navigateForm -> navigateForm()
 */
export function ChatProvider({
  formId,
  locale,
  children,
  suggestions,
}: ChatProviderProps) {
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

  const { addToolOutput, sendMessage, ...chat } = useChat<FormSurfUIMessage>({
    transport: chatTransport,
    async onToolCall({ toolCall }) {
      if (toolCall.dynamic) {
        return;
      }

      // Execute the appropriate client-side action with error handling
      switch (toolCall.toolName) {
        case "editFields": {
          try {
            const {
              input: { edits },
              // https://github.com/vercel/ai/issues/10995
            } = toolCall as unknown as FormSurfTools["editFields"];

            // Process each edit and collect results
            const results = edits.map((edit) =>
              suggestEdit.current(
                edit.fieldName,
                edit.suggestedValue,
                edit.reasoning,
              ),
            );

            void addToolOutput({
              tool: toolCall.toolName,
              toolCallId: toolCall.toolCallId,
              state: "output-available" as const,
              output: { results },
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
          break;
        }

        case "highlightFields": {
          try {
            const {
              input: { highlights },
            } = toolCall as unknown as FormSurfTools["highlightFields"];

            // Process each highlight and collect results
            const results = highlights.map((highlight) =>
              highlightField.current(highlight.fieldName, highlight.message),
            );

            void addToolOutput({
              tool: toolCall.toolName,
              toolCallId: toolCall.toolCallId,
              state: "output-available" as const,
              output: { results },
            });
          } catch (error) {
            void addToolOutput({
              tool: toolCall.toolName,
              toolCallId: toolCall.toolCallId,
              state: "output-error" as const,
              errorText: String(error),
            });
          }
          break;
        }

        case "navigateForm": {
          try {
            const {
              input: { direction, step },
            } = toolCall as unknown as FormSurfTools["navigateForm"];

            const output =
              direction === "goto"
                ? navigateForm.current("goto", step)
                : navigateForm.current(
                    direction === "next" ? "next" : "previous",
                  );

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
          break;
        }
      }
    },
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  });

  const sendMessageBound = useCallback(
    (...args: Parameters<typeof sendMessage>) => {
      const [message, options] = args;
      const requestOptions: ChatRequestOptions = options ?? {};
      const body: Record<string, unknown> =
        (requestOptions.body as Record<string, unknown> | undefined) ?? {};
      requestOptions.body = requestOptions.body ?? {};
      body.formId = formId;
      body.locale = locale;
      body.fieldState = getFieldState();
      requestOptions.body = body;
      return sendMessage(message, requestOptions);
    },
    [sendMessage, getFieldState, formId, locale],
  );

  const value: ChatContextValue = {
    ...chat,
    addToolOutput,
    sendMessage: sendMessageBound,
    suggestions,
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
