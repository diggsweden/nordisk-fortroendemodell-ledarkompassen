'use client';

/**
 * FormPageClient - Client component wrapper for form page.
 *
 * Provides the context providers (FormProvider, ChatProvider, FieldHandlersProvider)
 * and renders the form alongside the chat widget.
 */

import type { ReactNode } from 'react';
import { FormProvider } from 'react-hook-form';

import { ChatProvider } from '@/components/chat/chat-provider';
import { FieldHandlersProvider } from '@/hooks/use-field-handlers';
import {
  useHookFormActionState,
  type ActionState,
} from '@/hooks/use-hook-form-action-state';

import { FormContent } from './form-content';
import type { ResolvedFieldConfig } from '@/lib/schemas/types';

type FormPageClientProps = {
  /** Form ID for chat context */
  formId: string;
  /** Current locale */
  locale: string;
  /** Pre-translated field configurations */
  fieldConfigs: ResolvedFieldConfig[];
  /** Submit button label */
  submitLabel: string;
  /** Server action for form submission */
  submitAction: (prevState: ActionState, data: FormData) => Promise<ActionState>;
  /** Chat widget (passed as children for server component composition) */
  children: ReactNode;
};

const initialState: ActionState = { success: false };

/**
 * Client-side form page wrapper.
 *
 * Provides context for AI interactions and renders form + chat layout.
 * FormProvider is lifted here so ChatProvider can access form values.
 */
export function FormPageClient({
  formId,
  locale,
  fieldConfigs,
  submitLabel,
  submitAction,
  children,
}: FormPageClientProps) {
  const { runAction, state, isPending, form, formRef } =
    useHookFormActionState<ActionState>({
      action: submitAction,
      initialState,
    });

  return (
    <FormProvider {...form}>
      <FieldHandlersProvider>
        <ChatProvider formId={formId} locale={locale}>
          <div className="flex flex-col gap-8 lg:flex-row">
            {/* Form section */}
            <main className="w-full lg:flex-1 lg:max-w-xl">
              <FormContent
                formRef={formRef}
                form={form}
                runAction={runAction}
                state={state}
                isPending={isPending}
                fieldConfigs={fieldConfigs}
                submitLabel={submitLabel}
              />
            </main>

            {/* Chat section */}
            <aside className="w-full lg:w-96 lg:flex-shrink-0">
              {children}
            </aside>
          </div>
        </ChatProvider>
      </FieldHandlersProvider>
    </FormProvider>
  );
}
