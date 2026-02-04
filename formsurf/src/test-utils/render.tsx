/**
 * Test utilities for rendering components with required providers.
 *
 * Provides custom render functions that wrap components with FormProvider,
 * FieldHandlersProvider, and other necessary context.
 */

import { type RenderOptions, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement, ReactNode } from "react";
import {
  type DefaultValues,
  type FieldValues,
  FormProvider,
  useForm,
} from "react-hook-form";
import { FieldHandlersProvider } from "@/hooks/use-field-handlers";

type FormWrapperProps<T extends FieldValues> = {
  children: ReactNode;
  defaultValues?: DefaultValues<T>;
};

/**
 * Wrapper component that provides FormProvider and FieldHandlersProvider context.
 */
function FormWrapper<T extends FieldValues>({
  children,
  defaultValues,
}: FormWrapperProps<T>) {
  const form = useForm<T>({
    defaultValues,
  });

  return (
    <FormProvider {...form}>
      <FieldHandlersProvider>{children}</FieldHandlersProvider>
    </FormProvider>
  );
}

type RenderWithFormOptions<T extends FieldValues> = Omit<
  RenderOptions,
  "wrapper"
> & {
  defaultValues?: DefaultValues<T>;
};

/**
 * Render a component wrapped in FormProvider and FieldHandlersProvider.
 *
 * @example
 * ```tsx
 * const { result } = renderWithForm(<WrappedText fieldId="email" />, {
 *   defaultValues: { email: '' }
 * });
 * ```
 */
export function renderWithForm<T extends FieldValues = FieldValues>(
  ui: ReactElement,
  options: RenderWithFormOptions<T> = {},
) {
  const { defaultValues, ...renderOptions } = options;

  return render(ui, {
    wrapper: ({ children }) => (
      <FormWrapper<T> defaultValues={defaultValues}>{children}</FormWrapper>
    ),
    ...renderOptions,
  });
}

/**
 * Creates a custom wrapper with all test providers configured.
 * Use this when you need more control over provider configuration.
 *
 * @example
 * ```tsx
 * const Wrapper = createTestProviders({ defaultValues: { name: 'test' } });
 * const { result } = render(<Component />, { wrapper: Wrapper });
 * ```
 */
export function createTestProviders<T extends FieldValues = FieldValues>(
  options: { defaultValues?: DefaultValues<T> } = {},
) {
  return function TestProviders({ children }: { children: ReactNode }) {
    return (
      <FormWrapper<T> defaultValues={options.defaultValues}>
        {children}
      </FormWrapper>
    );
  };
}

// Re-export everything from testing-library and userEvent for convenience
export * from "@testing-library/react";
export { userEvent };
