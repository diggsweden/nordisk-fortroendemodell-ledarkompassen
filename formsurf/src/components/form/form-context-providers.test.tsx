import { act, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { useFormContext } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import sv from "@/messages/sv.json";

import { FormContextProviders } from "./form-context-providers";

// Override the global next-intl stub (vitest.setup.ts) with the real client
// pieces: these tests assert actual localized validation messages, so the
// key-passthrough useTranslations stub would defeat them. Targeted
// passthrough only — same rationale as the setup file.
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    NextIntlClientProvider: actual.NextIntlClientProvider,
    useTranslations: actual.useTranslations,
    useLocale: actual.useLocale,
    createTranslator: actual.createTranslator,
  };
});

/**
 * Client-side validation wiring: forms registered in
 * `@/forms/client-schemas` get a zodResolver so `trigger()` (the wizard's
 * forward-navigation gate) actually validates. Forms outside the registry
 * keep server-action-only validation, where trigger() passes vacuously.
 *
 * The resolver parses with the locale-aware error map, so validation
 * messages come from the `forms.validation` catalog of the active locale —
 * mirroring production, the wrapper provides intl context like the locale
 * layout does.
 */

const messagesByLocale = { en, sv };

function makeWrapper(formId: string, locale: "en" | "sv" = "en") {
  const submitAction = vi.fn(async () => ({ success: false }));
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider
        locale={locale}
        messages={messagesByLocale[locale]}
      >
        <FormContextProviders submitAction={submitAction} formId={formId}>
          {children}
        </FormContextProviders>
      </NextIntlClientProvider>
    );
  };
}

describe("FormContextProviders client-side validation", () => {
  it("trigger() fails on an empty required field for a registered form", async () => {
    const { result } = renderHook(() => useFormContext(), {
      wrapper: makeWrapper("hcg-self-assessment"),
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

  it("reports the localized required message for the active locale", async () => {
    const { result } = renderHook(() => useFormContext(), {
      wrapper: makeWrapper("hcg-self-assessment", "sv"),
    });

    await act(async () => {
      await result.current.trigger("project-description");
    });

    expect(
      result.current.getFieldState("project-description").error?.message,
    ).toBe("Detta fält är obligatoriskt");
  });

  it("reports the required message instead of a raw length complaint", async () => {
    const { result } = renderHook(() => useFormContext(), {
      wrapper: makeWrapper("hcg-self-assessment"),
    });

    await act(async () => {
      await result.current.trigger("project-description");
    });

    expect(
      result.current.getFieldState("project-description").error?.message,
    ).toBe("This field is required");
  });

  it("trigger() passes vacuously for a form without a client schema", async () => {
    // Every registered form has a client schema now; an unregistered id
    // exercises the schema-less branch (clientSchemas lookup → undefined).
    const { result } = renderHook(() => useFormContext(), {
      wrapper: makeWrapper("form-without-client-schema"),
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
