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
  useState,
} from "react";
import { useFormContext } from "react-hook-form";

import type { FieldState, FieldValue } from "@/hooks/types";
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import { useOptionalWizard } from "@/hooks/use-wizard";
import {
  committedFieldValue,
  shouldSendFieldToModel,
} from "@/lib/ai/field-state-filter";
import { getClientToolExecutor } from "@/lib/ai/tools/clientRegistry";
import type { WizardToolApi } from "@/lib/ai/tools/types";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import { classifyChatError } from "@/lib/chat/classify-error";

/** Context value - useChat return type with curried sendMessage */
type ChatContextValue = ReturnType<typeof useChat<FormSurfUIMessage>> & {
  suggestions?: string[];
  /** Conversation ID */
  conversationId: string;
  /** i18n key for the most recent chat error, or null when no error */
  chatError: string | null;
  /** Dismiss the current chat error */
  clearChatError: () => void;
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

// Static transport - sends only the last message (user message or assistant with tool-result)
// Server stores full history, client only needs to send new messages
const chatTransport = new DefaultChatTransport({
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
    // Transform to server's expected format: id + single message, preserve other fields
    return {
      ...rest,
      body: { ...body, id, message: lastMessage },
    };
  },
});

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

  const wizard = useOptionalWizard();

  // Wizard API handed to client tool executors (null on single-page forms).
  // Executors must use the landed page returned by goToPage or the
  // synchronous getCurrentPage — the reactive currentPage state only
  // updates when the provider re-renders.
  const wizardToolApi = useMemo<WizardToolApi | null>(
    () =>
      wizard
        ? {
            getCurrentPage: wizard.getCurrentPage,
            getPageCount: () => wizard.pages.length,
            // Tool-initiated navigation must not steal focus on failure
            goToPage: (page) => wizard.goToPage(page, { focusOnError: false }),
            getFieldPage: (fieldId) => wizard.pageForField(fieldId)?.page,
          }
        : null,
    [wizard],
  );

  // Ref workaround: useChat's onToolCall can capture the first render's
  // closure in this AI SDK version, so read the current API through a ref.
  const wizardToolApiRef = useRef(wizardToolApi);
  wizardToolApiRef.current = wizardToolApi;

  // Generate stable conversation ID for this chat session
  const conversationId = useMemo(() => crypto.randomUUID(), []);

  // Build field state for API request body. Send every field's real value,
  // then keep only those worth telling the model about (see
  // shouldSendFieldToModel) — this avoids the RHF dirty-field filter, whose
  // behavior depended on defaultValues and render subscriptions.
  const getFieldState = useCallback((): Record<string, FieldState> => {
    const metadata = fieldHandlers.getAllMetadata();
    const formValues = getValues();
    const fieldIds = fieldHandlers.getAllFieldIds();
    const fieldState: Record<string, FieldState> = {};

    for (const fieldId of fieldIds) {
      const meta = metadata[fieldId];
      const state: FieldState = {
        // Pending suggestions live in RHF for display; send the committed
        // (original) value, not the un-accepted suggestion.
        value: committedFieldValue(
          formValues[fieldId] as FieldValue,
          meta.editSuggestion,
        ),
        isHighlighted: meta.isHighlighted,
        editSuggestion: meta.editSuggestion,
      };
      if (shouldSendFieldToModel(state)) {
        fieldState[fieldId] = state;
      }
    }

    return fieldState;
  }, [fieldHandlers, getValues]);

  const [chatError, setChatError] = useState<string | null>(null);
  const clearChatError = useCallback(() => setChatError(null), []);

  const {
    addToolOutput,
    sendMessage,
    regenerate,
    resumeStream,
    status,
    ...chat
  } = useChat<FormSurfUIMessage>({
    id: conversationId,
    transport: chatTransport,
    onError(error) {
      setChatError(classifyChatError(error));
    },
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
          wizard: wizardToolApiRef.current,
        });

        // Execute and get the output
        const output = await boundExecutor(toolCall.input as never);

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

  // Wrap sendMessage to inject dynamic body fields
  const sendMessageBound = useCallback(
    (...args: Parameters<typeof sendMessage>) => {
      // Block sending while a previous request is in flight
      if (status !== "ready") {
        return Promise.resolve(undefined);
      }

      setChatError(null);

      const [message, options] = args;
      const requestOptions: ChatRequestOptions = options ?? {};

      // Inject dynamic fields via body (these get merged with the transport's request)
      const body: Record<string, unknown> =
        (requestOptions.body as Record<string, unknown> | undefined) ?? {};
      body.formId = formId;
      body.locale = locale;
      body.fieldState = getFieldState();
      if (wizard) {
        body.currentStep = wizard.currentPage;
      }
      requestOptions.body = body;

      return sendMessage(message, requestOptions);
    },
    [sendMessage, getFieldState, formId, locale, status, wizard],
  );

  // Wrap regenerate to inject dynamic body fields
  const regenerateBound = useCallback(
    (...args: Parameters<typeof regenerate>) => {
      const [options] = args;
      const requestOptions = options ?? {};

      const body: Record<string, unknown> =
        (requestOptions.body as Record<string, unknown> | undefined) ?? {};
      body.formId = formId;
      body.locale = locale;
      body.fieldState = getFieldState();
      if (wizard) {
        body.currentStep = wizard.currentPage;
      }
      requestOptions.body = body;

      return regenerate(requestOptions);
    },
    [regenerate, getFieldState, formId, locale, wizard],
  );

  // Wrap resumeStream to inject dynamic body fields
  const resumeStreamBound = useCallback(
    (...args: Parameters<typeof resumeStream>) => {
      const [options] = args;
      const requestOptions = options ?? {};

      const body: Record<string, unknown> =
        (requestOptions.body as Record<string, unknown> | undefined) ?? {};
      body.formId = formId;
      body.locale = locale;
      body.fieldState = getFieldState();
      if (wizard) {
        body.currentStep = wizard.currentPage;
      }
      requestOptions.body = body;

      return resumeStream(requestOptions);
    },
    [resumeStream, getFieldState, formId, locale, wizard],
  );

  const value: ChatContextValue = {
    ...chat,
    status,
    addToolOutput,
    sendMessage: sendMessageBound,
    regenerate: regenerateBound,
    resumeStream: resumeStreamBound,
    suggestions,
    conversationId,
    chatError,
    clearChatError,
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
