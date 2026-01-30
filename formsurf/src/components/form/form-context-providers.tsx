"use client";

/**
 * FormContextProviders - Thin client component for context providers.
 *
 * Provides FormProvider, ChatProvider, FieldHandlersProvider, and form action state.
 */

import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
} from "react";
import {
  type FieldValues,
  FormProvider,
  type UseFormReturn,
} from "react-hook-form";

import { ChatProvider } from "@/components/chat/chat-provider";
import { FieldHandlersProvider } from "@/hooks/use-field-handlers";
import {
  type ActionState,
  useHookFormActionState,
} from "@/hooks/use-hook-form-action-state";

type FormActionState = {
  formRef: RefObject<HTMLFormElement | null>;
  form: UseFormReturn;
  runAction: (data: FieldValues) => void;
  state: ActionState;
  isPending: boolean;
};

const FormActionStateContext = createContext<FormActionState | null>(null);

export function useFormActionState() {
  const ctx = useContext(FormActionStateContext);
  if (!ctx) {
    throw new Error(
      "useFormActionState must be used within FormContextProviders",
    );
  }
  return ctx;
}

type FormContextProvidersProps = {
  formId: string;
  locale: string;
  submitAction: (
    prevState: ActionState,
    data: FormData,
  ) => Promise<ActionState>;
  children: ReactNode;
  suggestions?: string[];
};

const initialState: ActionState = { success: false };

export function FormContextProviders({
  formId,
  locale,
  submitAction,
  suggestions,
  children,
}: FormContextProvidersProps) {
  const { runAction, state, isPending, form, formRef } =
    useHookFormActionState<ActionState>({
      action: submitAction,
      initialState,
    });

  return (
    <FormActionStateContext.Provider
      value={{ formRef, form, runAction, state, isPending }}
    >
      <FormProvider {...form}>
        <FieldHandlersProvider>
          <ChatProvider
            formId={formId}
            locale={locale}
            suggestions={suggestions}
          >
            {children}
          </ChatProvider>
        </FieldHandlersProvider>
      </FormProvider>
    </FormActionStateContext.Provider>
  );
}
