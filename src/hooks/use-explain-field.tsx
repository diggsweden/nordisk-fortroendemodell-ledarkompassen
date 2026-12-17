"use client";

/**
 * ExplainFieldProvider - Bridge from form fields to the lazily-mounted chat.
 *
 * FieldWrapper cannot call useFormChat() because ChatProvider is a sibling
 * (lazy-loaded under ChatDrawerMount), not an ancestor. This always-mounted
 * provider lets fields request an explanation; ChatProvider registers the
 * real handler on mount and flushes any queued request.
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useRef,
} from "react";

export type ExplainFieldRequest = {
  fieldId: string;
  label: string;
};

type ExplainFieldHandler = (request: ExplainFieldRequest) => void;

type ExplainFieldContextValue = {
  /** Ask the AI chat to explain a field. Queues if chat is not ready yet. */
  requestExplainField: (fieldId: string, label: string) => void;
  /** ChatProvider registers on mount; pass null on unmount. */
  setExplainHandler: (handler: ExplainFieldHandler | null) => void;
};

const ExplainFieldContext = createContext<ExplainFieldContextValue | null>(
  null,
);

type ExplainFieldProviderProps = {
  children: ReactNode;
};

export function ExplainFieldProvider({ children }: ExplainFieldProviderProps) {
  const handlerRef = useRef<ExplainFieldHandler | null>(null);
  const pendingRef = useRef<ExplainFieldRequest | null>(null);

  const requestExplainField = useCallback((fieldId: string, label: string) => {
    const request: ExplainFieldRequest = { fieldId, label };
    if (handlerRef.current) {
      handlerRef.current(request);
      return;
    }
    pendingRef.current = request;
  }, []);

  const setExplainHandler = useCallback(
    (handler: ExplainFieldHandler | null) => {
      handlerRef.current = handler;
      if (handler && pendingRef.current) {
        const pending = pendingRef.current;
        pendingRef.current = null;
        handler(pending);
      }
    },
    [],
  );

  return (
    <ExplainFieldContext.Provider
      value={{ requestExplainField, setExplainHandler }}
    >
      {children}
    </ExplainFieldContext.Provider>
  );
}

/** Must be used within an ExplainFieldProvider. */
export function useExplainField(): ExplainFieldContextValue {
  const context = useContext(ExplainFieldContext);

  if (!context) {
    throw new Error(
      "useExplainField must be used within an ExplainFieldProvider",
    );
  }

  return context;
}
