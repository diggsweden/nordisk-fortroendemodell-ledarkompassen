import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { useFormContext } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import { FormContextProviders } from "./form-context-providers";

/**
 * Client-side validation wiring: forms registered in
 * `@/forms/client-schemas` get a zodResolver so `trigger()` (the wizard's
 * forward-navigation gate) actually validates. Forms outside the registry
 * keep server-action-only validation, where trigger() passes vacuously.
 */

function makeWrapper(formId: string) {
  const submitAction = vi.fn(async () => ({ success: false }));
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <FormContextProviders submitAction={submitAction} formId={formId}>
        {children}
      </FormContextProviders>
    );
  };
}

describe("FormContextProviders client-side validation", () => {
  it("trigger() fails on an empty required field for a registered form", async () => {
    const { result } = renderHook(() => useFormContext(), {
      wrapper: makeWrapper("wizard-hcg-self-assessment"),
    });

    let valid: boolean | undefined;
    await act(async () => {
      valid = await result.current.trigger("project-description");
    });

    expect(valid).toBe(false);
    expect(
      result.current.getFieldState("project-description").error,
    ).toBeDefined();
  });

  it("trigger() passes vacuously for a form without a client schema", async () => {
    const { result } = renderHook(() => useFormContext(), {
      wrapper: makeWrapper("ai-risk-assessment"),
    });

    let valid: boolean | undefined;
    await act(async () => {
      valid = await result.current.trigger("project-description");
    });

    expect(valid).toBe(true);
    expect(
      result.current.getFieldState("project-description").error,
    ).toBeUndefined();
  });
});
