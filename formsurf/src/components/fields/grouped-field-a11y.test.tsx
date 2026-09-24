import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useFormContext } from "react-hook-form";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { FormContextProviders } from "@/components/form/form-context-providers";
import { prepareFieldConfigs } from "@/lib/form-utils";
import type {
  ResolvedCheckboxGroupConfig,
  ResolvedFieldConfig,
  ResolvedRadioConfig,
} from "@/lib/schemas/types";
import { WrappedCheckboxGroup } from "./wrapped-checkbox-group";
import { WrappedRadio } from "./wrapped-radio";

/**
 * Accessibility wiring of the grouped field variants (radio,
 * checkbox-group), which FieldWrapper renders through its `fieldset`
 * variant.
 *
 * A group of radios is one control with one question and one error, so the
 * name, the description and the error all belong to the GROUP — not to the
 * individual options. That means the grouping element has to be an element
 * assistive tech treats as a group, and the caption has to name it: a
 * `<legend>` names its enclosing `<fieldset>`, and `aria-describedby` on a
 * roleless `<div>` is announced to nobody, since assistive tech reads the
 * description of the element that has focus.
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

/**
 * Put the field in an error state so the wrapper's error branch renders.
 *
 * Set directly rather than triggered through the resolver: the subject here
 * is how the wrapper wires an error up, not whether a given schema rejects a
 * given value. (It also sidesteps the checkbox groups, whose
 * `z.array(z.string())` accepts an empty selection, so they cannot be made
 * to fail by emptiness at all.)
 */
function Invalidate({ fieldId }: { fieldId: string }) {
  const { setError } = useFormContext();
  return (
    <button
      type="button"
      onClick={() => setError(fieldId, { type: "manual", message: "Required" })}
    >
      validate
    </button>
  );
}

async function renderGrouped(node: ReactNode, fieldId: string) {
  render(
    <>
      {node}
      <Invalidate fieldId={fieldId} />
    </>,
    { wrapper: Wrapper },
  );
  await act(async () => {
    screen.getByText("validate").click();
  });
}

/**
 * The element assistive tech reports as the group: a <fieldset> maps to role
 * `group`, and an explicit role="group"/"radiogroup" counts too.
 */
function groupElement() {
  const group = document.querySelector(
    'fieldset, [role="group"], [role="radiogroup"]',
  );
  if (!group) throw new Error("No grouping element rendered");
  return group;
}

describe.each([
  {
    label: "radio group",
    fieldId: "users-informed",
    render: (config: ResolvedFieldConfig) => (
      <WrappedRadio config={config as ResolvedRadioConfig} />
    ),
  },
  {
    label: "checkbox group",
    fieldId: "affected-groups",
    render: (config: ResolvedFieldConfig) => (
      <WrappedCheckboxGroup config={config as ResolvedCheckboxGroupConfig} />
    ),
  },
])("$label accessibility", ({ fieldId, render: renderField }) => {
  it("names the group with the question", async () => {
    const config = configFor(fieldId);
    await renderGrouped(renderField(config), fieldId);

    // A <legend> only names the <fieldset> it is inside; rendered loose it
    // names nothing. The question text sits in its own element inside the
    // legend so the fieldset can point aria-labelledby at it, hence the
    // closest() rather than a direct `selector: "legend"` match.
    const legend = screen.getByText(config.label).closest("legend");
    expect(legend).not.toBeNull();
    expect(legend?.closest("fieldset")).toBe(groupElement());
  });

  it("names the group with the question only once", async () => {
    const config = configFor(fieldId);
    await renderGrouped(renderField(config), fieldId);

    // Browsers compute a group's name from the whole legend subtree, and a
    // <button> in there contributes its own name. The explain button's is
    // "Ask the AI about <question>", so without an explicit label the group
    // announced the question and then announced it again as part of the
    // button — measured in Chrome, on every group in the form.
    //
    // Asserted structurally rather than with toHaveAccessibleName:
    // dom-accessibility-api does not model that embedded-control
    // contribution, so it reports a clean name whether the fix is present or
    // not, and the assertion would guard nothing (verified by reverting).
    const labelledBy = groupElement().getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();

    const caption = document.getElementById(labelledBy as string);
    expect(caption?.textContent).toBe(config.label);
    // The point of the indirection: whatever names the group must not
    // contain the button.
    expect(caption?.querySelector("button")).toBeNull();
  });

  it("describes the group with its error", async () => {
    const config = configFor(fieldId);
    await renderGrouped(renderField(config), fieldId);

    const error = document.querySelector("[data-field-error]");
    expect(error).not.toBeNull();
    expect(error?.id).toBeTruthy();
    expect(
      groupElement().getAttribute("aria-describedby")?.split(/\s+/),
    ).toContain(error?.id);
  });

  it("marks the group invalid", async () => {
    await renderGrouped(renderField(configFor(fieldId)), fieldId);

    expect(groupElement()).toHaveAttribute("aria-invalid", "true");
  });

  it("does not mark the individual options invalid", async () => {
    await renderGrouped(renderField(configFor(fieldId)), fieldId);

    // Validity is a property of the group, not of each option — flagging
    // every option would have a screen reader announce "invalid" on all of
    // them while the user arrows through.
    for (const option of document.querySelectorAll("input")) {
      expect(option).not.toHaveAttribute("aria-invalid", "true");
    }
  });
});
