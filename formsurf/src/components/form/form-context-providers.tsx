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
import { FieldHandlersProvider } from "@/hooks/use-field-handlers";
import {
  type ActionState,
  useHookFormActionState,
} from "@/hooks/use-hook-form-action-state";
import { SuggestionReviewProvider } from "@/hooks/use-suggestion-review";

type FormActionState = {
  formRef: RefObject<HTMLFormElement | null>;
  form: UseFormReturn;
  runAction: (data: FieldValues) => void;
  state: ActionState;
  isPending: boolean;
};

const FormActionStateContext = createContext<FormActionState | null>(null);

const FormIdContext = createContext<string | null>(null);

export function useFormId() {
  const ctx = useContext(FormIdContext);
  if (!ctx) {
    throw new Error("useFormId must be used within FormContextProviders");
  }
  return ctx;
}

export function FormIdProvider({
  formId,
  children,
}: {
  formId: string;
  children: ReactNode;
}) {
  return (
    <FormIdContext.Provider value={formId}>{children}</FormIdContext.Provider>
  );
}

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
  submitAction: (
    prevState: ActionState,
    data: FormData,
  ) => Promise<ActionState>;
  children: ReactNode;
  formId: string;
};

const initialState: ActionState = { success: false };

export function FormContextProviders({
  submitAction,
  formId,
  children,
}: FormContextProvidersProps) {
  const { runAction, state, isPending, form, formRef } =
    useHookFormActionState<ActionState>({
      action: submitAction,
      initialState,
    });

  return (
    <FormIdProvider formId={formId}>
      <FormActionStateContext.Provider
        value={{ formRef, form, runAction, state, isPending }}
      >
        <FormProvider {...form}>
          <FieldHandlersProvider>
            <SuggestionReviewProvider>{children}</SuggestionReviewProvider>
          </FieldHandlersProvider>
        </FormProvider>
      </FormActionStateContext.Provider>
    </FormIdProvider>
  );
}
