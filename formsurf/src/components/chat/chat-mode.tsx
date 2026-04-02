"use client";

/**
 * ChatModeContext — Registration API for chat mode switching.
 *
 * The ChatProvider lives in the layout (never unmounts). Pages register
 * their mode, field state provider, and tool executor on mount.
 * When no page registers (or a non-form page mounts), mode is "standalone".
 *
 * On mode transitions, active streams are stopped and any incomplete
 * assistant message is removed to avoid broken tool calls.
 */

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import type { FieldHandlersContextValue, FieldState } from "@/hooks/types";

export type ChatMode = "form" | "standalone";

export type FormRegistration = {
  getFieldState: () => Record<string, FieldState>;
  fieldHandlers: FieldHandlersContextValue;
};

type ChatModeStore = {
  mode: ChatMode;
  registration: FormRegistration | null;
};

type ChatModeContextValue = {
  /** Current chat mode */
  getMode: () => ChatMode;
  /** Current form registration (null in standalone mode) */
  getRegistration: () => FormRegistration | null;
  /** Subscribe to mode changes */
  subscribe: (callback: () => void) => () => void;
  /** Register form context (called by form page on mount) */
  registerForm: (registration: FormRegistration) => void;
  /** Unregister form context (called by form page on unmount) */
  unregisterForm: () => void;
  /** Callback for ChatProvider to run on mode transitions */
  onModeTransition: React.RefObject<(() => void) | null>;
};

const ChatModeContext = createContext<ChatModeContextValue | null>(null);

export function ChatModeProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<ChatModeStore>({
    mode: "standalone",
    registration: null,
  });
  const listenersRef = useRef(new Set<() => void>());
  const onModeTransitionRef = useRef<(() => void) | null>(null);

  const notify = useCallback(() => {
    for (const listener of listenersRef.current) {
      listener();
    }
  }, []);

  const subscribe = useCallback((callback: () => void) => {
    listenersRef.current.add(callback);
    return () => listenersRef.current.delete(callback);
  }, []);

  const getMode = useCallback(() => storeRef.current.mode, []);
  const getRegistration = useCallback(() => storeRef.current.registration, []);

  const registerForm = useCallback(
    (registration: FormRegistration) => {
      const prevMode = storeRef.current.mode;
      storeRef.current = { mode: "form", registration };
      if (prevMode !== "form") {
        onModeTransitionRef.current?.();
      }
      notify();
    },
    [notify],
  );

  const unregisterForm = useCallback(() => {
    const prevMode = storeRef.current.mode;
    storeRef.current = { mode: "standalone", registration: null };
    if (prevMode !== "standalone") {
      onModeTransitionRef.current?.();
    }
    notify();
  }, [notify]);

  const value: ChatModeContextValue = {
    getMode,
    getRegistration,
    subscribe,
    registerForm,
    unregisterForm,
    onModeTransition: onModeTransitionRef,
  };

  return (
    <ChatModeContext.Provider value={value}>
      {children}
    </ChatModeContext.Provider>
  );
}

/**
 * Hook for the ChatProvider to reactively read the current mode.
 */
export function useChatMode(): ChatMode {
  const ctx = useContext(ChatModeContext);
  if (!ctx) throw new Error("useChatMode requires ChatModeProvider");
  return useSyncExternalStore(ctx.subscribe, ctx.getMode, () => "standalone");
}

/**
 * Hook for the ChatProvider to read the current form registration.
 */
export function useChatModeContext(): ChatModeContextValue {
  const ctx = useContext(ChatModeContext);
  if (!ctx) throw new Error("useChatModeContext requires ChatModeProvider");
  return ctx;
}

/**
 * Hook for form pages to register their form context with the chat.
 * Registers on mount, unregisters on unmount.
 */
export function useRegisterFormChat(registration: FormRegistration): void {
  const ctx = useContext(ChatModeContext);

  useEffect(() => {
    if (!ctx) return;
    ctx.registerForm(registration);
    return () => {
      ctx.unregisterForm();
    };
  }, [ctx, registration]);
}
