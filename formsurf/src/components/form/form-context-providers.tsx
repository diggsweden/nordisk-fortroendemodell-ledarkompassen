"use client";

/**
 * FormContextProviders - Thin client component for context providers.
 *
 * Provides FormProvider, ChatProvider, FieldHandlersProvider, and form action state.
 */

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useMemo,
} from "react";
import {
  type FieldValues,
  FormProvider,
  type UseFormReturn,
} from "react-hook-form";
import { PoliteAnnouncerProvider } from "@/components/a11y/polite-announcer";
import { FieldStateDevtool } from "@/components/dev/field-state-devtool";
import { clientSchemas } from "@/forms/client-schemas";
import type { FormId } from "@/forms/form-ids";
import { ExplainFieldProvider } from "@/hooks/use-explain-field";
import { FieldHandlersProvider } from "@/hooks/use-field-handlers";
import {
  type ActionState,
  useHookFormActionState,
} from "@/hooks/use-hook-form-action-state";
import { SuggestionReviewProvider } from "@/hooks/use-suggestion-review";
import { createI18nErrorMap } from "@/lib/schemas/validation";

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
  // Locale-aware validation messages: the error map translates zod issues
  // via the forms.validation catalog, matching what the server action
  // produces for the same input. next-intl's t is referentially stable per
  // locale, so it's a sound memo dependency.
  const t = useTranslations();

  // Client-side validation is opt-in per form via the clientSchemas
  // registry; forms without an entry keep server-action-only validation
  // (RHF trigger()/handleSubmit() then pass vacuously). Memoized so
  // useForm's resolver identity doesn't churn across renders.
  const resolver = useMemo(() => {
    const schema = clientSchemas[formId as FormId];
    return schema
      ? zodResolver(schema, { error: createI18nErrorMap(t) })
      : undefined;
  }, [formId, t]);

  const { runAction, state, isPending, form, formRef } =
    useHookFormActionState<ActionState>({
      action: submitAction,
      initialState,
      resolver,
    });

  return (
    <FormIdProvider formId={formId}>
      <FormActionStateContext.Provider
        value={{ formRef, form, runAction, state, isPending }}
      >
        <FormProvider {...form}>
          <FieldHandlersProvider>
            <ExplainFieldProvider>
              <PoliteAnnouncerProvider>
                <SuggestionReviewProvider>
                  {children}
                  <FieldStateDevtool />
                </SuggestionReviewProvider>
              </PoliteAnnouncerProvider>
            </ExplainFieldProvider>
          </FieldHandlersProvider>
        </FormProvider>
      </FormActionStateContext.Provider>
    </FormIdProvider>
  );
}
