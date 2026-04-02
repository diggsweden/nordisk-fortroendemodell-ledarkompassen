"use client";

/**
 * FieldHandlersProvider - Context provider for AI tool -> field communication.
 *
 * Stores field handlers in a Map ref (not state) to avoid re-renders when
 * handlers are registered/unregistered.
 *
 * @example
 * ```tsx
 * // In form component
 * <FieldHandlersProvider>
 *   <FormRenderer ... />
 * </FieldHandlersProvider>
 *
 * // In AI tool handler
 * const { getHandler } = useFieldHandlers();
 * const handler = getHandler('email');
 * handler?.highlight();
 * ```
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useRef,
} from "react";

import type {
  FieldHandler,
  FieldHandlersContextValue,
  FieldMetadata,
} from "./types";

const FieldHandlersContext = createContext<FieldHandlersContextValue | null>(
  null,
);

type FieldHandlersProviderProps = {
  children: ReactNode;
};

/**
 * Provider for field handler registry.
 * Uses refs to avoid re-renders when handlers change.
 */
export function FieldHandlersProvider({
  children,
}: FieldHandlersProviderProps) {
  // Use ref to store handlers - NEVER useState
  // This ensures no re-renders when handlers are added/removed
  const handlersRef = useRef<Map<string, FieldHandler>>(new Map());

  const registerHandler = useCallback(
    (fieldId: string, handler: FieldHandler) => {
      handlersRef.current.set(fieldId, handler);
    },
    [],
  );

  const unregisterHandler = useCallback((fieldId: string) => {
    handlersRef.current.delete(fieldId);
  }, []);

  const getHandler = useCallback((fieldId: string) => {
    return handlersRef.current.get(fieldId);
  }, []);

  const getAllFieldIds = useCallback(() => {
    return Array.from(handlersRef.current.keys());
  }, []);

  const getAllMetadata = useCallback(() => {
    const metadata: Record<string, FieldMetadata> = {};
    for (const [fieldId, handler] of handlersRef.current) {
      metadata[fieldId] = handler.getMetadata();
    }
    return metadata;
  }, []);

  const value: FieldHandlersContextValue = {
    registerHandler,
    unregisterHandler,
    getHandler,
    getAllFieldIds,
    getAllMetadata,
  };

  return (
    <FieldHandlersContext.Provider value={value}>
      {children}
    </FieldHandlersContext.Provider>
  );
}

/**
 * Hook to access the field handlers registry.
 * Must be used within a FieldHandlersProvider.
 */
export function useFieldHandlers(): FieldHandlersContextValue {
  const context = useContext(FieldHandlersContext);

  if (!context) {
    throw new Error(
      "useFieldHandlers must be used within a FieldHandlersProvider",
    );
  }

  return context;
}

/**
 * Hook to optionally access field handlers.
 * Returns null when used outside a FieldHandlersProvider (e.g. standalone chat).
 */
export function useOptionalFieldHandlers(): FieldHandlersContextValue | null {
  return useContext(FieldHandlersContext);
}
