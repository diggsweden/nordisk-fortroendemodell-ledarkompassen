'use client';

/**
 * FormRenderer - Main form orchestrator with React Hook Form integration.
 *
 * Receives pre-translated field configurations from the server
 * and handles form state and submission via Server Action.
 *
 * Uses useActionState for Server Action state management (React 19).
 * Pattern from: https://github.com/react-hook-form/react-hook-form/issues/10391
 */

import { useActionState, useEffect, useRef } from 'react';
import { useForm, FormProvider } from 'react-hook-form';

import type { ResolvedFieldConfig } from '@/lib/schemas/types';

import { FieldRenderer } from './field-renderer';

type ActionState = {
  success: boolean;
  errors?: Record<string, string[] | undefined>;
  message?: string;
};

type FormRendererProps = {
  formId: string;
  fieldConfigs: ResolvedFieldConfig[];
  submitLabel: string;
  submitAction: (formId: string, data: Record<string, unknown>) => Promise<ActionState>;
};

const initialState: ActionState = { success: false };

export function FormRenderer({
  formId,
  fieldConfigs,
  submitLabel,
  submitAction,
}: FormRendererProps) {
  const methods = useForm({
    mode: 'all',
  });

  // Track if form has been validated (to prevent infinite loop from requestSubmit)
  const isValidatedRef = useRef(false);

  // Wrap the server action to work with FormData
  const boundAction = async (
    _prevState: ActionState,
    formData: FormData
  ): Promise<ActionState> => {
    const data = Object.fromEntries(formData);
    return submitAction(formId, data);
  };

  const [state, formAction, isPending] = useActionState(boundAction, initialState);

  // Sync server errors back to RHF fields
  useEffect(() => {
    if (state.errors) {
      for (const [field, messages] of Object.entries(state.errors)) {
        if (messages && messages[0]) {
          methods.setError(field, { message: messages[0] });
        }
      }
    }
    if (state.success) {
      methods.reset();
    }
  }, [state, methods]);

  // RHF validation gate - if valid, trigger native form submission
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    // If already validated, let the form action handle it
    if (isValidatedRef.current) {
      isValidatedRef.current = false;
      return;
    }

    // Prevent default to run async validation
    e.preventDefault();

    const isValid = await methods.trigger();

    if (!isValid) {
      return;
    }

    // Valid - mark as validated and trigger native form submission
    isValidatedRef.current = true;
    e.currentTarget.requestSubmit();
  };

  return (
    <FormProvider {...methods}>
      <form
        action={formAction}
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-6"
        noValidate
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
