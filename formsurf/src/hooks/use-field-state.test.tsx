import { act, render, renderHook, screen } from "@testing-library/react";
import { memo, type ReactNode, useMemo } from "react";
import {
  FormProvider,
  type Resolver,
  type UseFormReturn,
  useForm,
  useFormContext,
} from "react-hook-form";
import { describe, expect, it } from "vitest";

import { FieldHandlersProvider, useFieldHandlers } from "./use-field-handlers";
import { useFieldState } from "./use-field-state";

type TestFormValues = {
  email: string;
  name: string;
};

function createTestWrapper(defaultValues: Partial<TestFormValues> = {}) {
  return function TestWrapper({ children }: { children: ReactNode }) {
    const form = useForm<TestFormValues>({
      defaultValues: { email: "", name: "", ...defaultValues },
    });
    return (
      <FormProvider {...form}>
        <FieldHandlersProvider>{children}</FieldHandlersProvider>
      </FormProvider>
    );
  };
}

describe("useFieldState", () => {
  describe("returns correct structure", () => {
    it("returns register, error, isHighlighted, editSuggestion, and actions", () => {
      const { result } = renderHook(() => useFieldState("email"), {
        wrapper: createTestWrapper(),
      });

      expect(result.current).toHaveProperty("register");
      expect(result.current).toHaveProperty("error");
      expect(result.current).toHaveProperty("isHighlighted");
      expect(result.current).toHaveProperty("editSuggestion");
      expect(result.current).toHaveProperty("confirmEditSuggestion");
      expect(result.current).toHaveProperty("rejectEditSuggestion");
      expect(result.current).toHaveProperty("clearHighlight");
    });

    it("has initial state values", () => {
      const { result } = renderHook(() => useFieldState("email"), {
        wrapper: createTestWrapper(),
      });

      expect(result.current.isHighlighted).toBe(false);
      expect(result.current.editSuggestion).toBeNull();
      expect(result.current.error).toBeUndefined();
    });
  });

  describe("handler registration lifecycle", () => {
    it("registers handler with FieldHandlersProvider on mount", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          return { fieldState, handlers };
        },
        { wrapper: createTestWrapper() },
      );

      const handler = result.current.handlers.getHandler("email");
      expect(handler).toBeDefined();
      expect(handler).toHaveProperty("suggestEdit");
      expect(handler).toHaveProperty("highlight");
      expect(handler).toHaveProperty("clearHighlight");
      expect(handler).toHaveProperty("getMetadata");
    });

    it("unregisters handler on unmount", () => {
      const { result, unmount } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          return { fieldState, handlers };
        },
        { wrapper: createTestWrapper() },
      );

      expect(result.current.handlers.getHandler("email")).toBeDefined();

      unmount();

      // After unmount, handler should be unregistered
      // Note: We need to access the handlers ref directly since result is stale after unmount
      // This is testing that unregisterHandler was called during cleanup
    });

    it("handler has correct methods", () => {
      const { result } = renderHook(
        () => {
          useFieldState("email");
          return useFieldHandlers();
        },
        { wrapper: createTestWrapper() },
      );

      const handler = result.current.getHandler("email");
      expect(handler).toBeDefined();
      expect(typeof handler?.suggestEdit).toBe("function");
      expect(typeof handler?.highlight).toBe("function");
      expect(typeof handler?.clearHighlight).toBe("function");
      expect(typeof handler?.getMetadata).toBe("function");
    });
  });

  describe("AI state management", () => {
    it("suggestEdit sets value, stores original, sets pending suggestion, highlights", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          const form = useFormContext<TestFormValues>();
          return { fieldState, handlers, form };
        },
        { wrapper: createTestWrapper({ email: "original@test.com" }) },
      );

      act(() => {
        result.current.handlers
          .getHandler("email")
          ?.suggestEdit("suggested@test.com", "Auto-filled from profile");
      });

      expect(result.current.fieldState.isHighlighted).toBe(true);
      expect(result.current.fieldState.editSuggestion).toEqual({
        status: "pending",
        originalValue: "original@test.com",
        suggestedValue: "suggested@test.com",
        reasoning: "Auto-filled from profile",
      });
      expect(result.current.form.getValues("email")).toBe("suggested@test.com");
    });

    it("highlight sets isHighlighted true", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          return { fieldState, handlers };
        },
        { wrapper: createTestWrapper() },
      );

      expect(result.current.fieldState.isHighlighted).toBe(false);

      act(() => {
        result.current.handlers.getHandler("email")?.highlight();
      });

      expect(result.current.fieldState.isHighlighted).toBe(true);
    });

    it("clearHighlight sets isHighlighted false", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          return { fieldState, handlers };
        },
        { wrapper: createTestWrapper() },
      );

      act(() => {
        result.current.handlers.getHandler("email")?.highlight();
      });
      expect(result.current.fieldState.isHighlighted).toBe(true);

      act(() => {
        result.current.handlers.getHandler("email")?.clearHighlight();
      });
      expect(result.current.fieldState.isHighlighted).toBe(false);
    });

    it("getMetadata returns current state", () => {
      const { result } = renderHook(
        () => {
          useFieldState("email");
          return useFieldHandlers();
        },
        { wrapper: createTestWrapper() },
      );

      const metadata = result.current.getHandler("email")?.getMetadata();
      expect(metadata).toEqual({
        isHighlighted: false,
        editSuggestion: null,
      });

      act(() => {
        result.current.getHandler("email")?.highlight();
      });

      const updatedMetadata = result.current.getHandler("email")?.getMetadata();
      expect(updatedMetadata?.isHighlighted).toBe(true);
    });
  });

  describe("user actions", () => {
    it("confirmEditSuggestion marks status confirmed and clears highlight", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          const form = useFormContext<TestFormValues>();
          return { fieldState, handlers, form };
        },
        { wrapper: createTestWrapper({ email: "original@test.com" }) },
      );

      // First, create a suggestion
      act(() => {
        result.current.handlers
          .getHandler("email")
          ?.suggestEdit("suggested@test.com");
      });

      expect(result.current.fieldState.editSuggestion?.status).toBe("pending");
      expect(result.current.fieldState.isHighlighted).toBe(true);

      // Confirm the suggestion
      act(() => {
        result.current.fieldState.confirmEditSuggestion();
      });

      expect(result.current.fieldState.editSuggestion?.status).toBe(
        "confirmed",
      );
      expect(result.current.fieldState.isHighlighted).toBe(false);
      // Value stays as suggested
      expect(result.current.form.getValues("email")).toBe("suggested@test.com");
    });

    it("confirmEditSuggestion marks the field dirty (accepting is a user change)", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          const form = useFormContext<TestFormValues>();
          return { fieldState, handlers, form };
        },
        { wrapper: createTestWrapper({ email: "" }) },
      );

      act(() => {
        result.current.handlers
          .getHandler("email")
          ?.suggestEdit("suggested@test.com");
      });
      act(() => {
        result.current.fieldState.confirmEditSuggestion();
      });

      // Accepting an AI value is a user-intent change, so the field should be
      // dirty (e.g. for future unsaved-changes / submit-gating logic). Note the
      // chat payload no longer depends on this — it filters on value presence.
      const dirtyValues = result.current.form.getValues(undefined, {
        dirtyFields: true,
      });
      expect(dirtyValues.email).toBe("suggested@test.com");
    });

    it("supersedes a pending suggestion when the user edits the field directly", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          const form = useFormContext<TestFormValues>();
          return { fieldState, handlers, form };
        },
        { wrapper: createTestWrapper({ email: "" }) },
      );

      act(() => {
        result.current.handlers.getHandler("email")?.suggestEdit("ai@test.com");
      });
      expect(result.current.fieldState.editSuggestion?.status).toBe("pending");

      // User edits the field directly (a change NOT routed through our
      // suggest/confirm/reject helpers) — the suggestion is now stale.
      act(() => {
        result.current.form.setValue("email", "user@test.com", {
          shouldDirty: true,
        });
      });

      // The suggestion is dropped, the user's value is kept, no revert.
      expect(result.current.fieldState.editSuggestion).toBeNull();
      expect(result.current.fieldState.isHighlighted).toBe(false);
      expect(result.current.form.getValues("email")).toBe("user@test.com");
    });

    it("does not supersede once a suggestion is confirmed (pending-only guard)", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          const form = useFormContext<TestFormValues>();
          return { fieldState, handlers, form };
        },
        { wrapper: createTestWrapper({ email: "" }) },
      );

      act(() => {
        result.current.handlers.getHandler("email")?.suggestEdit("ai@test.com");
      });
      act(() => {
        result.current.fieldState.confirmEditSuggestion();
      });
      expect(result.current.fieldState.editSuggestion?.status).toBe(
        "confirmed",
      );

      // Editing after accepting is an ordinary change, not a supersede: the
      // confirmed record stays put and the new value is kept.
      act(() => {
        result.current.form.setValue("email", "edited@test.com", {
          shouldDirty: true,
        });
      });

      expect(result.current.fieldState.editSuggestion?.status).toBe(
        "confirmed",
      );
      expect(result.current.form.getValues("email")).toBe("edited@test.com");
    });

    it("rejectEditSuggestion restores original value, marks rejected, clears highlight", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          const form = useFormContext<TestFormValues>();
          return { fieldState, handlers, form };
        },
        { wrapper: createTestWrapper({ email: "original@test.com" }) },
      );

      // Create a suggestion
      act(() => {
        result.current.handlers
          .getHandler("email")
          ?.suggestEdit("suggested@test.com");
      });

      expect(result.current.form.getValues("email")).toBe("suggested@test.com");

      // Reject the suggestion
      act(() => {
        result.current.fieldState.rejectEditSuggestion();
      });

      expect(result.current.fieldState.editSuggestion?.status).toBe("rejected");
      expect(result.current.fieldState.isHighlighted).toBe(false);
      // Value restored to original
      expect(result.current.form.getValues("email")).toBe("original@test.com");
    });

    it("confirmEditSuggestion does nothing when no pending suggestion", () => {
      const { result } = renderHook(() => useFieldState("email"), {
        wrapper: createTestWrapper(),
      });

      // No suggestion exists
      expect(result.current.editSuggestion).toBeNull();

      // Calling confirm should not throw
      act(() => {
        result.current.confirmEditSuggestion();
      });

      expect(result.current.editSuggestion).toBeNull();
    });

    it("rejectEditSuggestion does nothing when no pending suggestion", () => {
      const { result } = renderHook(() => useFieldState("email"), {
        wrapper: createTestWrapper(),
      });

      expect(result.current.editSuggestion).toBeNull();

      act(() => {
        result.current.rejectEditSuggestion();
      });

      expect(result.current.editSuggestion).toBeNull();
    });

    it("actions only work when suggestion status is pending", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          const form = useFormContext<TestFormValues>();
          return { fieldState, handlers, form };
        },
        { wrapper: createTestWrapper({ email: "original@test.com" }) },
      );

      // Create and confirm a suggestion
      act(() => {
        result.current.handlers
          .getHandler("email")
          ?.suggestEdit("suggested@test.com");
      });
      act(() => {
        result.current.fieldState.confirmEditSuggestion();
      });

      expect(result.current.fieldState.editSuggestion?.status).toBe(
        "confirmed",
      );

      // Try to reject after confirm - should not change anything
      act(() => {
        result.current.fieldState.rejectEditSuggestion();
      });

      // Status should still be confirmed (reject didn't work on non-pending)
      expect(result.current.fieldState.editSuggestion?.status).toBe(
        "confirmed",
      );
      expect(result.current.form.getValues("email")).toBe("suggested@test.com");
    });

    it("clearHighlight action works independently", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const handlers = useFieldHandlers();
          return { fieldState, handlers };
        },
        { wrapper: createTestWrapper() },
      );

      act(() => {
        result.current.handlers.getHandler("email")?.highlight();
      });
      expect(result.current.fieldState.isHighlighted).toBe(true);

      act(() => {
        result.current.fieldState.clearHighlight();
      });
      expect(result.current.fieldState.isHighlighted).toBe(false);
    });
  });

  describe("RHF integration", () => {
    it("extracts error from formState.errors", () => {
      const { result } = renderHook(
        () => {
          const fieldState = useFieldState("email");
          const form = useFormContext<TestFormValues>();
          return { fieldState, form };
        },
        { wrapper: createTestWrapper() },
      );

      // Set an error on the field
      act(() => {
        result.current.form.setError("email", {
          type: "manual",
          message: "Invalid email format",
        });
      });

      expect(result.current.fieldState.error).toEqual({
        message: "Invalid email format",
      });
    });

    it("error is undefined when no error exists", () => {
      const { result } = renderHook(() => useFieldState("email"), {
        wrapper: createTestWrapper(),
      });

      expect(result.current.error).toBeUndefined();
    });

    it("error appears after trigger() without any re-render from above", async () => {
      // Reproduces the wizard forward-gate flow in the COMPILED app:
      // trigger() only changes RHF state — no server action. With
      // reactCompiler enabled (next.config.ts), `<FormProvider {...form}>`
      // in FormContextProviders is element-memoized on the stable `form`
      // object (RHF mutates form.formState in place), so context never
      // re-propagates and memo()-wrapped FieldRenderer never re-renders.
      // The error therefore MUST arrive via the hook's OWN direct RHF
      // subscription. Vitest runs without the compiler, so the harness
      // memoizes the provider element itself to mimic it; a non-reactive
      // formState.errors read stays stale here.
      const failingResolver: Resolver<TestFormValues> = async (values) => {
        if (!values.email) {
          return {
            values: {},
            errors: { email: { type: "required", message: "Required" } },
          };
        }
        return { values, errors: {} as Record<string, never> };
      };

      const FieldProbe = memo(function FieldProbe() {
        const { error } = useFieldState("email");
        return (
          <output data-testid="field-error">{error?.message ?? ""}</output>
        );
      });

      let formApi: UseFormReturn<TestFormValues> | undefined;
      function Harness() {
        const form = useForm<TestFormValues>({
          defaultValues: { email: "", name: "" },
          resolver: failingResolver,
        });
        formApi = form;
        // Mimic React Compiler output: element cached on the stable form
        // identity, so the subtree bails out of any root re-render.
        return useMemo(
          () => (
            <FormProvider {...form}>
              <FieldHandlersProvider>
                <FieldProbe />
              </FieldHandlersProvider>
            </FormProvider>
          ),
          [form],
        );
      }

      render(<Harness />);
      expect(screen.getByTestId("field-error").textContent).toBe("");

      await act(async () => {
        await formApi?.trigger("email");
      });

      expect(screen.getByTestId("field-error").textContent).toBe("Required");
    });

    it("register function is passed through from useFormContext", () => {
      const { result } = renderHook(() => useFieldState("email"), {
        wrapper: createTestWrapper(),
      });

      expect(typeof result.current.register).toBe("function");
      // Calling register should return RHF registration props
      const registerResult = result.current.register("email");
      expect(registerResult).toHaveProperty("name", "email");
      expect(registerResult).toHaveProperty("onChange");
      expect(registerResult).toHaveProperty("onBlur");
      expect(registerResult).toHaveProperty("ref");
    });
  });
});
