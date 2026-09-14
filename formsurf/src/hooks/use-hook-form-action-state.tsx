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
  // shouldFocusError: false — RHF would focus the first invalid field on a
  // rejected submit, which on a wizard is often inside a hidden page (a
  // no-op that spends the attempt) and on any layout says nothing about how
  // much is left. The layout owns that focus: the wizard's error summary,
  // or an explicit setFocus on the single-page form.
  const form = useForm({
    mode: "onTouched",
    resolver,
    shouldFocusError: false,
  });

  // Sync server errors to RHF for field-level display. Where the user is
  // sent afterwards is the layout's call (FormContent): on a wizard the
  // rejected fields may sit on hidden pages, where neither scrollIntoView
  // nor focus() can reach them, so the error summary takes focus instead.
  useEffect(() => {
    if (state.errors) {
      for (const [field, messages] of Object.entries(state.errors)) {
        if (messages?.[0]) {
          form.setError(field, { message: messages[0] });
        }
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
