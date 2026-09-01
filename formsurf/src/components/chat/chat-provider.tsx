"use client";

/**
 * ChatProvider - React context wrapping Vercel AI SDK's useChat().
 *
 * Provides chat state to children and handles AI tool call execution
 * by routing to client tool executors via the clientRegistry.
 */

import { useChat } from "@ai-sdk/react";
import type { FinishReason } from "ai";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useFormContext } from "react-hook-form";

import type { FieldState, FieldValue } from "@/hooks/types";
import { useExplainField } from "@/hooks/use-explain-field";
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
import {
  hasSeenAssistantIntro,
  markAssistantIntroSeen,
} from "@/lib/chat/intro-session";

/**
 * A turn that has actually ended, as opposed to a stream that has paused.
 * `onFinish` fires once per request, and a reply that calls a client tool takes
 * several: the SDK resubmits when `sendAutomaticallyWhen` holds, so the only
 * reliable end-of-turn marker is a finish reason that is not "tool-calls".
 */
export type ChatTurnEnd = {
  /** Increments per ended turn, so consumers can react to repeats. */
  sequence: number;
  finishReason?: FinishReason;
  /** The user stopped generation, or the connection dropped. */
  wasInterrupted: boolean;
};

/** Context value - useChat return type with curried sendMessage */
type ChatContextValue = ReturnType<typeof useChat<FormSurfUIMessage>> & {
  /** The most recently ended turn, or null before the first one ends */
  turnEnd: ChatTurnEnd | null;
  suggestions?: string[];
  /** Conversation ID */
  conversationId: string;
  /** i18n key for the most recent chat error, or null when no error */
  chatError: string | null;
  /** Dismiss the current chat error */
  clearChatError: () => void;
  /** Whether the first-visit intro card is showing */
  isIntroOpen: boolean;
  /** Accept the intro and morph it into the open drawer */
  acceptIntro: () => void;
  /** Dismiss the intro without opening the drawer */
  dismissIntro: () => void;
  /** Whether the chat drawer is open */
  isDrawerOpen: boolean;
  /** Open the chat drawer */
  openDrawer: () => void;
  /** Close the chat drawer */
  closeDrawer: () => void;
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

/** Data injected into every chat request body. Held in a ref so the static
 *  transport reads the latest without being recreated per render. */
type RequestContext = {
  formId: string;
  locale: string;
  currentStep: number | undefined;
  getFieldState: () => Record<string, FieldState>;
};

// Workaround for https://github.com/vercel/ai/issues/9256 - strip user-agent
const patchedFetch: typeof fetch = async (url, init) => {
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
};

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
  const { setExplainHandler } = useExplainField();
  const t = useTranslations("chat");

  const wizard = useOptionalWizard();

  const [turnEnd, setTurnEnd] = useState<ChatTurnEnd | null>(null);
  const turnSequence = useRef(0);

  const [isIntroOpen, setIsIntroOpen] = useState(
    () => !hasSeenAssistantIntro(),
  );
  const [isDrawerOpen, setIsDrawerOpen] = useState(() =>
    hasSeenAssistantIntro(),
  );

  const finishIntro = useCallback((openDrawerAfter: boolean) => {
    markAssistantIntroSeen();
    setIsIntroOpen(false);
    setIsDrawerOpen(openDrawerAfter);
  }, []);

  const acceptIntro = useCallback(() => finishIntro(true), [finishIntro]);
  const dismissIntro = useCallback(() => finishIntro(false), [finishIntro]);

  const openDrawer = useCallback(() => {
    if (isIntroOpen) markAssistantIntroSeen();
    setIsIntroOpen(false);
    setIsDrawerOpen(true);
  }, [isIntroOpen]);
  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);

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

  // Latest request-context in a ref so the transport (created once) always
  // reads current values. This is what lets AUTO-continuation requests
  // (sendAutomaticallyWhen, after a client tool runs) carry field state too —
  // they never pass through the send wrappers below.
  const requestContextRef = useRef<RequestContext>({
    formId,
    locale,
    currentStep: wizard?.currentPage,
    getFieldState,
  });
  requestContextRef.current = {
    formId,
    locale,
    currentStep: wizard?.currentPage,
    getFieldState,
  };

  const chatTransport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        fetch: patchedFetch,
        // Sends only the last message; server stores full history. Injects the
        // live request context so every request — manual or auto — includes it.
        prepareSendMessagesRequest: ({ id, messages, body, ...rest }) => {
          const lastMessage = messages[messages.length - 1];
          const ctx = requestContextRef.current;
          return {
            ...rest,
            body: {
              ...body,
              id,
              message: lastMessage,
              formId: ctx.formId,
              locale: ctx.locale,
              fieldState: ctx.getFieldState(),
              ...(ctx.currentStep !== undefined
                ? { currentStep: ctx.currentStep }
                : {}),
            },
          };
        },
      }),
    [],
  );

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
    onFinish({ finishReason, isAbort, isDisconnect, isError, messages }) {
      // "tool-calls" means the SDK is about to resubmit for the next step, so
      // the turn continues. Anything else ends it. When a provider omits the
      // reason, fall back to the same predicate `sendAutomaticallyWhen` uses.
      const willContinue =
        !(isAbort || isDisconnect || isError) &&
        (finishReason === "tool-calls" ||
          (finishReason === undefined &&
            lastAssistantMessageIsCompleteWithToolCalls({ messages })));

      if (willContinue) {
        return;
      }

      turnSequence.current += 1;
      setTurnEnd({
        sequence: turnSequence.current,
        finishReason,
        wasInterrupted: isAbort || isDisconnect,
      });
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

  // Gate sends while a request is in flight and clear stale errors. Request
  // body fields (formId, locale, fieldState, currentStep) are injected by the
  // transport's prepareSendMessagesRequest, so they apply to every request.
  const sendMessageBound = useCallback(
    (...args: Parameters<typeof sendMessage>) => {
      if (status !== "ready") {
        return Promise.resolve(undefined);
      }
      setChatError(null);
      return sendMessage(...args);
    },
    [sendMessage, status],
  );

  // Register field→chat bridge: open drawer and send an explain prompt.
  // Queued requests from before this provider mounted are flushed by
  // setExplainHandler itself.
  useEffect(() => {
    setExplainHandler(({ fieldId, label }) => {
      setIsDrawerOpen(true);
      void sendMessageBound({
        text: t("explainFieldPrompt", { label, fieldId }),
      });
    });
    return () => setExplainHandler(null);
  }, [setExplainHandler, sendMessageBound, t]);

  const value: ChatContextValue = {
    ...chat,
    status,
    turnEnd,
    addToolOutput,
    sendMessage: sendMessageBound,
    regenerate,
    resumeStream,
    suggestions,
    conversationId,
    chatError,
    clearChatError,
    isIntroOpen,
    acceptIntro,
    dismissIntro,
    isDrawerOpen,
    openDrawer,
    closeDrawer,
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
