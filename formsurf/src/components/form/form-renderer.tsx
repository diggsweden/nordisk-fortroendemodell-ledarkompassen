'use client';

/**
 * FormRenderer - Main form orchestrator with React Hook Form integration.
 *
 * Receives pre-translated field configurations from the server
 * and handles form state and submission via Server Action.
 *
 * Uses useHookFormActionState for RHF + useActionState integration.
 * Server handles validation, RHF displays errors and manages state.
 */

import { FormProvider } from 'react-hook-form';

import type { ResolvedFieldConfig } from '@/lib/schemas/types';
import {
  useHookFormActionState,
  type ActionState,
} from '@/hooks/use-hook-form-action-state';

import { FieldRenderer } from './field-renderer';
import { useCallback, type FormEventHandler } from 'react';

type FormRendererProps = {
  fieldConfigs: ResolvedFieldConfig[];
  submitLabel: string;
  submitAction: (
    prevState: ActionState,
    data: FormData
  ) => Promise<ActionState>;
};

const initialState: ActionState = { success: false };

export function FormRenderer({
  fieldConfigs,
  submitLabel,
  submitAction,
}: FormRendererProps) {
  const { runAction, state, isPending, form, formRef } =
    useHookFormActionState<ActionState>({
      action: submitAction,
      initialState,
    });

  const doSubmit = useCallback<FormEventHandler<HTMLFormElement>>((e) => {
    void form.handleSubmit(runAction)(e);
  }, [form, runAction]);

  return (
    <FormProvider {...form}>
      <form
        ref={formRef}
        onSubmit={doSubmit}
        className="space-y-6"
      >
        {fieldConfigs.map((config) => (
          <FieldRenderer key={config.name} config={config} />
        ))}

        {state.message && (
          <div
            role="alert"
            className={`rounded-md p-4 text-sm ${
              state.success
                ? 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-400'
                : 'bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-400'
            }`}
          >
            {state.message}
          </div>
        )}

        <div className="pt-4">
          <button
            type="submit"
            disabled={isPending}
            className="w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:opacity-50 disabled:cursor-not-allowed dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {isPending ? 'Submitting...' : submitLabel}
          </button>
        </div>
      </form>
    </FormProvider>
  );
}
