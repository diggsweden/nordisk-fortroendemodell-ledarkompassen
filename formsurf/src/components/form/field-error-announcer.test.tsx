import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import {
  FormProvider,
  type Resolver,
  useForm,
  useFormContext,
} from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import { useWizard, WizardProvider } from "@/hooks/use-wizard";
import type { WizardPage } from "@/lib/form-wizard";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";
import en from "@/messages/en.json";
import { FieldErrorAnnouncer } from "./field-error-announcer";

// Real next-intl: what the region SAYS is the feature. Same targeted
// passthrough as wizard-error-summary.test.
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    NextIntlClientProvider: actual.NextIntlClientProvider,
    useTranslations: actual.useTranslations,
    useLocale: actual.useLocale,
  };
});

const fieldConfigs = [
  {
    id: "description",
    label: "What is your initiative about?",
    inputType: "textarea",
    required: true,
  },
  {
    id: "purpose",
    label: "Who is it for?",
    inputType: "textarea",
    required: false,
  },
  { id: "choice", label: "Pick one", inputType: "text", required: true },
] satisfies ResolvedFieldConfig[];

type Values = { description: string; purpose: string; choice: string };

const resolver: Resolver<Values> = async (values) => {
  const errors: Record<string, { type: string; message: string }> = {};
  if (!values.description) {
    errors.description = { type: "required", message: "Required" };
  }
  if (!values.choice) {
    errors.choice = { type: "required", message: "Required" };
  }
  return Object.keys(errors).length > 0
    ? { values: {}, errors }
    : { values, errors: {} as Record<string, never> };
};

const pages: WizardPage[] = [
  {
    page: 1,
    title: "About",
    numberedIndex: null,
    numberedTotal: 1,
    sections: [
      {
        key: "s.about",
        title: "About",
        numbered: false,
        fieldIds: ["description", "purpose", "choice"],
      },
    ],
    fieldIds: ["description", "purpose", "choice"],
  },
  {
    page: 2,
    title: "P1",
    numberedIndex: 1,
    numberedTotal: 1,
    sections: [{ key: "s.p1", title: "P1", numbered: true, fieldIds: [] }],
    fieldIds: [],
  },
];

/**
 * The fields, each inside the wrapper FieldWrapper gives them (the
 * `data-field-wrapper` attribute is what the announcer keys on). `choice` has
 * two controls in ONE wrapper, the shape of a radio or checkbox group.
 */
function Fields() {
  const { register } = useFormContext<Values>();
  return (
    <>
      <div data-field-wrapper="description">
        <textarea aria-label="description" {...register("description")} />
      </div>
      <div data-field-wrapper="purpose">
        <textarea aria-label="purpose" {...register("purpose")} />
      </div>
      <div data-field-wrapper="choice">
        <input aria-label="choice a" {...register("choice")} />
        <input aria-label="choice b" {...register("choice")} />
      </div>
      <button type="button">Elsewhere</button>
    </>
  );
}

function Harness() {
  return (
    <form>
      <FieldErrorAnnouncer fieldConfigs={fieldConfigs} />
      <Fields />
    </form>
  );
}

function WizardHarness() {
  const { goToPage } = useWizard();
  return (
    <form>
      <FieldErrorAnnouncer fieldConfigs={fieldConfigs} />
      <Fields />
      <button type="button" onClick={() => void goToPage(2)}>
        Next
      </button>
    </form>
  );
}

function Wrapper({ children }: { children: ReactNode }) {
  // onTouched, as the real form: validation runs when the user leaves a
  // field, which is the event this component exists for.
  const form = useForm<Values>({
    defaultValues: { description: "", purpose: "", choice: "" },
    resolver,
    mode: "onTouched",
  });
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <FormProvider {...form}>
        <WizardProvider pages={pages}>{children}</WizardProvider>
      </FormProvider>
    </NextIntlClientProvider>
  );
}

const region = () => screen.getByRole("status");

/** Let the announcer's deferred write (and anything cancelling it) run. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
  });

describe("FieldErrorAnnouncer", () => {
  it("is an empty polite status region until there is something to say", () => {
    render(<Harness />, { wrapper: Wrapper });

    expect(region()).toHaveAttribute("aria-live", "polite");
    expect(region()).toHaveTextContent("");
  });

  it("names the field and its message when the user leaves it invalid", async () => {
    render(<Harness />, { wrapper: Wrapper });
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("description"));
    await user.tab();

    await waitFor(() =>
      expect(region()).toHaveTextContent(
        "What is your initiative about?: Required",
      ),
    );
  });

  it("says nothing when the field left is valid", async () => {
    render(<Harness />, { wrapper: Wrapper });
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("description"), "Something");
    await user.tab();
    await settle();

    expect(region()).toHaveTextContent("");
  });

  it("says nothing when the field left has no rule to break", async () => {
    render(<Harness />, { wrapper: Wrapper });
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("purpose"));
    await user.tab();
    await settle();

    expect(region()).toHaveTextContent("");
  });

  it("stays quiet while focus moves within the same field", async () => {
    // Arrowing through a radio group or tabbing between checkboxes leaves
    // one control for another inside the same wrapper; the user has not
    // left the question.
    render(<Harness />, { wrapper: Wrapper });
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("choice a"));
    await user.click(screen.getByLabelText("choice b"));
    await settle();

    expect(region()).toHaveTextContent("");
  });

  it("stays quiet when focus leaves the form altogether", async () => {
    // A popover, a select's listbox, the chat drawer: the user is still busy
    // with something, and a Radix select in particular moves focus OUT of
    // the form into its portaled list the moment it opens.
    render(
      <>
        <Harness />
        <button type="button">Outside</button>
      </>,
      { wrapper: Wrapper },
    );
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("description"));
    await user.click(screen.getByRole("button", { name: "Outside" }));
    await settle();

    expect(region()).toHaveTextContent("");
  });

  it("announces the same error again the next time the field is left", async () => {
    // A live region only speaks when its content CHANGES; the same text
    // written twice is silent the second time. The region is emptied on
    // every leave so the next write is a change.
    render(<Harness />, { wrapper: Wrapper });
    const user = userEvent.setup();
    const text = "What is your initiative about?: Required";
    const seen: string[] = [];
    const observer = new MutationObserver(() => {
      seen.push(region().textContent ?? "");
    });
    observer.observe(region(), {
      childList: true,
      characterData: true,
      subtree: true,
    });

    await user.click(screen.getByLabelText("description"));
    await user.tab();
    await waitFor(() => expect(region()).toHaveTextContent(text));
    await user.click(screen.getByLabelText("description"));
    await user.tab();
    await waitFor(() =>
      expect(seen.filter((entry) => entry === text)).toHaveLength(2),
    );
    observer.disconnect();

    // Emptied in between, so the second write was a change.
    const first = seen.indexOf(text);
    expect(seen.slice(first + 1)).toContain("");
  });

  it("yields to a refusal: the summary announces, and lists the field", async () => {
    render(<WizardHarness />, { wrapper: Wrapper });
    const user = userEvent.setup();

    // Leaving the empty field for the Next button, which the gate refuses.
    // The refusal is announced by the summary taking focus; a second, polite
    // "description: Required" on top would be the double announcement this
    // design exists to avoid.
    await user.click(screen.getByLabelText("description"));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await settle();

    expect(region()).toHaveTextContent("");
  });
});
