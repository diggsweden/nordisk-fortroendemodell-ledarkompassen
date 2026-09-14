import { act, render } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  type FieldValues,
  type UseFormReturn,
  useFormContext,
} from "react-hook-form";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { FieldRenderer } from "@/components/form/field-renderer";
import { FormContextProviders } from "@/components/form/form-context-providers";
import { prepareFieldConfigs } from "@/lib/form-utils";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";

/**
 * The error slot must occupy its space before there is an error to put in it.
 *
 * Validation runs on blur, so a message can appear or disappear on the very
 * pointerdown that presses a button. Mounting or unmounting it there moves
 * everything below by its own height plus the stack gap — measured at 36px,
 * which is enough to carry the wizard's Next button out from under the
 * cursor. The browser then dispatches mousedown and mouseup to different
 * elements (or misses the button with both) and synthesises no click at all,
 * so the press is silently swallowed and the user has to press twice.
 *
 * happy-dom has no layout engine, so this asserts the structure that makes
 * the reservation possible rather than the pixels: the slot is rendered in
 * both states, and the message lands inside it. The absence of movement
 * itself is verified in a real browser.
 */

let configs: ResolvedFieldConfig[];

beforeAll(async () => {
  configs = await prepareFieldConfigs("ai-risk-assessment", "en");
});

const configFor = (id: string) => {
  const config = configs.find((candidate) => candidate.id === id);
  if (!config) throw new Error(`No field config for "${id}"`);
  return config;
};

type FormHandle = { current: UseFormReturn<FieldValues> | null };

function CaptureForm({ handle }: { handle: FormHandle }) {
  handle.current = useFormContext();
  return null;
}

function Wrapper({ children }: { children: ReactNode }) {
  const submitAction = vi.fn(async () => ({ success: false }));
  return (
    <FormContextProviders
      submitAction={submitAction}
      formId="ai-risk-assessment"
    >
      {children}
    </FormContextProviders>
  );
}

function renderField(fieldId: string) {
  const handle: FormHandle = { current: null };
  const { container } = render(
    <>
      <FieldRenderer config={configFor(fieldId)} />
      <CaptureForm handle={handle} />
    </>,
    { wrapper: Wrapper },
  );
  return { handle, container };
}

/** The reserved box: a min-height element inside the field's wrapper. */
const slotIn = (container: HTMLElement) =>
  container.querySelector('[data-field-wrapper] [class*="min-h-"]');

// One per FieldWrapper variant: fieldset (groups), inline (checkbox),
// stacked (everything else). All three render the slot separately.
describe.each([
  { variant: "fieldset", fieldId: "ai-system-type" },
  { variant: "stacked", fieldId: "organization-name" },
  { variant: "inline-or-stacked", fieldId: "users-informed" },
])("error slot: $variant", ({ fieldId }) => {
  it("is rendered before any error exists", () => {
    const { container } = renderField(fieldId);

    expect(container.querySelectorAll("[data-field-error]")).toHaveLength(0);
    expect(slotIn(container)).not.toBeNull();
  });

  it("holds the message inside the same box once rejected", async () => {
    const { handle, container } = renderField(fieldId);
    const slot = slotIn(container);

    await act(async () => {
      await handle.current?.trigger(fieldId);
    });

    const message = container.querySelector("[data-field-error]");
    // organization-name is optional, so it never rejects — the slot still has
    // to be there, which the first case covers.
    if (!message) return;

    // Same element, and the message is a child of it: the box was not
    // created by the error appearing.
    expect(slotIn(container)).toBe(slot);
    expect(slot?.contains(message)).toBe(true);
  });
});
