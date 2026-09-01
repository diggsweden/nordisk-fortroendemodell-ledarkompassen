"use client";

import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { type FieldValues, type Resolver, useForm } from "react-hook-form";

/**
 * Standard action state shape for form submissions.
 */
export interface ActionState {
  success: boolean;
  errors?: Record<string, string[] | undefined>;
  message?: string;
  analysisError?: string;
}

interface Props<TState extends ActionState> {
  action: (state: Awaited<TState>, data: FormData) => TState | Promise<TState>;
  initialState: Awaited<TState>;
  /**
   * Optional client-side validation resolver (e.g. zodResolver). Without it,
   * RHF's trigger()/handleSubmit() validation passes vacuously and only the
   * server action validates.
   */
  resolver?: Resolver<FieldValues>;
}

/**
 * Combines React Hook Form with useActionState for server action submissions.
 *
 * - Uses formRef to build FormData from the form element
 * - Syncs server validation errors to RHF for field-level display
 * - Resets form on successful submission
 *
 * @example
 * ```tsx
 * const { runAction, state, isPending, form, formRef } = useHookFormActionState({
 *   action: submitAndAnalyze,
 *   initialState: { success: false },
 * });
 *
 * return (
 *   <FormProvider {...form}>
 *     <form ref={formRef} onSubmit={form.handleSubmit(runAction)} noValidate>
 *       ...
 *     </form>
 *   </FormProvider>
 * );
 * ```
 */
export function useHookFormActionState<TState extends ActionState>({
  action,
  initialState,
  resolver,
}: Props<TState>) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, actionFn, isPending] = useActionState(action, initialState);
  const form = useForm({ mode: "onTouched", resolver });

  // Sync server errors to RHF for field-level display, then scroll to first error
  useEffect(() => {
    if (state.errors) {
      const fieldNames = Object.keys(state.errors);
      for (const [field, messages] of Object.entries(state.errors)) {
        if (messages?.[0]) {
          form.setError(field, { message: messages[0] });
        }
      }
      if (fieldNames.length > 0) {
        requestAnimationFrame(() => {
          const firstField = fieldNames[0];
          const input = formRef.current?.querySelector(
            `[name="${firstField}"], [data-field-id="${firstField}"]`,
          );
          if (input) {
            const wrapper = input.closest("[data-field-wrapper]") ?? input;
            wrapper.scrollIntoView({ behavior: "smooth", block: "center" });
            if (input instanceof HTMLElement) {
              input.focus({ preventScroll: true });
            }
          }
        });
      }
    }
    if (state.success) {
      form.reset();
    }
  }, [state, form]);

  /**
   * Submit handler that builds FormData from formRef.
   * Use with form.handleSubmit() to gate on RHF validation if configured.
   */
  const runAction = useCallback(() => {
    const formEl = formRef.current;
    if (!formEl) return;
    startTransition(() => {
      actionFn(new FormData(formEl));
    });
  }, [actionFn]);

  return { runAction, isPending, state, form, formRef };
}
