import { act, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
 * A field showing an error loses it the moment the user fixes it.
 *
 * RHF cannot express this. `reValidateMode: "onChange"` is the right
 * semantics but is consulted only when `isSubmitted`, whose one write site is
 * inside handleSubmit — and the wizard's per-page gate uses `trigger()`, so it
 * never arms. `mode` is no help either: it is global to the whole wizard (one
 * useForm, every page mounted inside it), so arming change-validation for the
 * rejected page arms it for every page, and a field with a minimum length
 * then complains at every character until it is satisfied.
 *
 * So scope it to the field rather than the page: while a field carries an
 * error, revalidate it on its own change. The error is the arming signal, so
 * there is no page bookkeeping and no global state, and a field that has
 * never been rejected stays quiet. Fixing the value at the keystroke or click
 * that fixes it — rather than one blur later — is the whole point.
 */

let aiRisk: ResolvedFieldConfig[];
let hcg: ResolvedFieldConfig[];

beforeAll(async () => {
  aiRisk = await prepareFieldConfigs("ai-risk-assessment", "en");
  hcg = await prepareFieldConfigs("hcg-self-assessment", "en");
});

const pick = (configs: ResolvedFieldConfig[], id: string) => {
  const config = configs.find((candidate) => candidate.id === id);
  if (!config) throw new Error(`No field config for "${id}"`);
  return config;
};

type FormHandle = { current: UseFormReturn<FieldValues> | null };

function CaptureForm({ handle }: { handle: FormHandle }) {
  handle.current = useFormContext();
  return null;
}

function makeWrapper(formId: string) {
  const submitAction = vi.fn(async () => ({ success: false }));
  return ({ children }: { children: ReactNode }) => (
    <FormContextProviders submitAction={submitAction} formId={formId}>
      {children}
    </FormContextProviders>
  );
}

function renderField(formId: string, config: ResolvedFieldConfig) {
  const handle: FormHandle = { current: null };
  render(
    <>
      <FieldRenderer config={config} />
      <CaptureForm handle={handle} />
    </>,
    { wrapper: makeWrapper(formId) },
  );
  return handle;
}

const messages = () => document.querySelectorAll("[data-field-error]").length;

/** Reject the field the way the wizard's forward gate does. */
async function reject(handle: FormHandle, fieldId: string) {
  await act(async () => {
    await handle.current?.trigger(fieldId);
  });
  expect(messages()).toBe(1);
}

describe("a rejected field revalidates as it is edited", () => {
  it("clears a checkbox group's error on selection, with no blur", async () => {
    const user = userEvent.setup();
    const config = pick(aiRisk, "ai-system-type");
    const handle = renderField("ai-risk-assessment", config);
    await reject(handle, config.id);

    // A Radix checkbox is a button; clicking it focuses and changes but
    // blurs nothing, so no mode built on blur would clear this.
    await user.click(document.querySelectorAll('[role="checkbox"]')[0]);

    expect(messages()).toBe(0);
  });

  it("clears a radio group's error on selection", async () => {
    const user = userEvent.setup();
    const config = pick(aiRisk, "users-informed");
    const handle = renderField("ai-risk-assessment", config);
    await reject(handle, config.id);

    await user.click(document.querySelectorAll('input[type="radio"]')[0]);

    expect(messages()).toBe(0);
  });

  it("clears a textarea's error on the keystroke that satisfies it", async () => {
    const user = userEvent.setup();
    const config = pick(hcg, "project-description");
    const handle = renderField("hcg-self-assessment", config);
    await reject(handle, config.id);

    await user.type(
      document.querySelector("textarea") as HTMLTextAreaElement,
      "a",
    );

    expect(messages()).toBe(0);
  });

  it("brings the error back when an edit leaves the field invalid again", async () => {
    const user = userEvent.setup();
    const config = pick(aiRisk, "ai-system-type");
    const handle = renderField("ai-risk-assessment", config);
    await reject(handle, config.id);

    const option = document.querySelectorAll('[role="checkbox"]')[0];
    await user.click(option);
    expect(messages()).toBe(0);

    // Back to an empty selection.
    await user.click(option);

    expect(messages()).toBe(1);
  });

  it("stays quiet on a field that has never been rejected", async () => {
    const user = userEvent.setup();
    const config = pick(aiRisk, "ai-system-type");
    renderField("ai-risk-assessment", config);

    // Select then deselect without ever validating. This is what a global
    // flip to change-validation would cost: errors on pages the user has not
    // reached, and a minimum-length field complaining mid-word.
    const option = document.querySelectorAll('[role="checkbox"]')[0];
    await user.click(option);
    await user.click(option);

    expect(messages()).toBe(0);
  });
});
