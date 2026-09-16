import { act, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  type FieldValues,
  type UseFormReturn,
  useFormContext,
} from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import { FieldRenderer } from "@/components/form/field-renderer";
import { FormContextProviders } from "@/components/form/form-context-providers";
import type { InputType, ResolvedFieldConfig } from "@/lib/schemas/types";

/**
 * Every input type must be focusable by field id.
 *
 * React Hook Form focuses a field by invoking `focus()` on the ref it holds
 * for it — `setFocus` ("This API will invoke focus method from the ref, so
 * it's important to provide ref during register") is the one path. The
 * wizard's error-summary links, the single-page layout's rejected-field
 * focus and the AI tools all go through it (`shouldFocusError` and the
 * gate's `trigger` run with focus OFF on purpose: the summary owns that
 * focus). A field whose ref was never attached is silently unfocusable:
 * following its link in the summary would leave focus where it was.
 *
 * `register` attaches the ref for the native inputs. The controlled wrappers
 * have to forward `field.ref` from useController themselves, which is easy to
 * forget for a group, where there is no single obvious element to put it on.
 *
 * Exhaustive over InputType — a new type fails here until it is listed.
 */

const OPTIONS = [
  { value: "first", label: "First" },
  { value: "second", label: "Second" },
];

function configFor(inputType: InputType): ResolvedFieldConfig {
  const base = { id: `field-${inputType}`, label: `Label ${inputType}` };
  switch (inputType) {
    case "select":
    case "radio":
    case "checkbox-group":
      return { ...base, inputType, required: true, options: OPTIONS };
    default:
      return { ...base, inputType, required: true };
  }
}

/**
 * Every member of InputType.
 *
 * Built from a `satisfies Record<InputType, true>` map rather than a plain
 * array so the exhaustiveness is enforced: a plain `InputType[]` compiles
 * happily with a member missing, which would drop that type's coverage
 * silently. Adding an input type now breaks the typecheck until it is listed.
 */
const INPUT_TYPES = Object.keys({
  text: true,
  email: true,
  password: true,
  tel: true,
  url: true,
  number: true,
  textarea: true,
  select: true,
  radio: true,
  checkbox: true,
  "checkbox-group": true,
} satisfies Record<InputType, true>) as InputType[];

type FormHandle = { current: UseFormReturn<FieldValues> | null };

function CaptureForm({ handle }: { handle: FormHandle }) {
  handle.current = useFormContext();
  return null;
}

function Wrapper({ children }: { children: ReactNode }) {
  const submitAction = vi.fn(async () => ({ success: false }));
  // Unregistered id: no resolver, so these tests measure focus alone and do
  // not depend on any form's schema.
  return (
    <FormContextProviders submitAction={submitAction} formId="focus-fixture">
      {children}
    </FormContextProviders>
  );
}

/** Is this the field's own control, rather than caption decoration? */
function isFieldControl(element: HTMLElement | null) {
  if (!element) return false;
  return element.matches(
    'input:not([type="hidden"]), select, textarea, [role="checkbox"], [role="radio"], [role="combobox"]',
  );
}

describe.each(INPUT_TYPES)("focus by field id: %s", (inputType) => {
  it("lands on a control belonging to the field", async () => {
    const config = configFor(inputType);
    const handle: FormHandle = { current: null };

    render(
      <>
        <FieldRenderer config={config} />
        <CaptureForm handle={handle} />
      </>,
      { wrapper: Wrapper },
    );

    await act(async () => {
      handle.current?.setFocus(config.id);
    });

    // setFocus defers the focus() call into a setTimeout, so this has to wait.
    await waitFor(() => {
      const active = document.activeElement as HTMLElement | null;

      expect(
        active
          ?.closest("[data-field-wrapper]")
          ?.getAttribute("data-field-wrapper"),
      ).toBe(config.id);

      // Being inside the wrapper is not enough: the caption's explain button
      // is in there too, and comes FIRST in document order.
      expect(isFieldControl(active)).toBe(true);
    });
  });
});
