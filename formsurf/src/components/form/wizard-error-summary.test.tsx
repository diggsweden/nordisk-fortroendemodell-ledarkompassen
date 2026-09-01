import { render, screen } from "@testing-library/react";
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
import { fieldAnchorId } from "@/lib/field-anchor";
import type { WizardPage } from "@/lib/form-wizard";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";
import en from "@/messages/en.json";
import { WizardErrorSummary } from "./wizard-error-summary";

// Override the global next-intl stub (vitest.setup.ts) with the real client
// pieces: what the summary SAYS is the feature here — which step, how many
// answers, whose question texts — and a key-passthrough stub renders none of
// it. Targeted passthrough only, same rationale as the setup file.
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    NextIntlClientProvider: actual.NextIntlClientProvider,
    useTranslations: actual.useTranslations,
    useLocale: actual.useLocale,
  };
});

const pages: WizardPage[] = [
  {
    page: 1,
    title: "About your initiative",
    numberedIndex: null,
    numberedTotal: 2,
    sections: [
      {
        key: "s.about",
        title: "About your initiative",
        numbered: false,
        fieldIds: ["description", "purpose"],
      },
    ],
    fieldIds: ["description", "purpose"],
  },
  {
    page: 2,
    title: "Principle 1",
    numberedIndex: 1,
    numberedTotal: 2,
    sections: [{ key: "s.p1", title: "P1", numbered: true, fieldIds: ["q1"] }],
    fieldIds: ["q1"],
  },
];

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
    required: true,
  },
  { id: "q1", label: "Question one", inputType: "textarea", required: true },
] satisfies ResolvedFieldConfig[];

type Values = { description: string; purpose: string; q1: string };

/** Rejects whichever of page 1's two fields is still empty. */
const resolver: Resolver<Values> = async (values) => {
  const errors: Record<string, { type: string; message: string }> = {};
  if (!values.description) {
    errors.description = { type: "required", message: "Required" };
  }
  if (!values.purpose) {
    errors.purpose = { type: "required", message: "Required" };
  }
  return Object.keys(errors).length > 0
    ? { values: {}, errors }
    : { values, errors: {} as Record<string, never> };
};

function FieldInput({ name }: { name: keyof Values }) {
  const { register } = useFormContext<Values>();
  // The wrapper id is what the summary links to; the registered ref is what
  // RHF focuses. FieldWrapper provides both in the real form.
  return (
    <div id={fieldAnchorId(name)}>
      <textarea aria-label={name} {...register(name)} />
    </div>
  );
}

/** The summary, something to provoke a refused jump, and the fields. */
function Harness() {
  const { goToPage } = useWizard();
  return (
    <>
      <WizardErrorSummary fieldConfigs={fieldConfigs} />
      <button type="button" onClick={() => void goToPage(2)}>
        Next
      </button>
      {fieldConfigs.map((config) => (
        <FieldInput key={config.id} name={config.id as keyof Values} />
      ))}
    </>
  );
}

function Wrapper({ children }: { children: ReactNode }) {
  const form = useForm<Values>({
    defaultValues: { description: "", purpose: "", q1: "" },
    resolver,
  });
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <FormProvider {...form}>
        <WizardProvider pages={pages}>{children}</WizardProvider>
      </FormProvider>
    </NextIntlClientProvider>
  );
}

const clickNext = () =>
  userEvent.click(screen.getByRole("button", { name: "Next" }));

const summary = () => screen.getByTestId("wizard-error-summary");

const linkTexts = () =>
  screen.getAllByRole("link").map((link) => link.textContent);

describe("WizardErrorSummary", () => {
  it("renders nothing until a jump is refused", () => {
    render(<Harness />, { wrapper: Wrapper });

    expect(
      screen.queryByTestId("wizard-error-summary"),
    ).not.toBeInTheDocument();
  });

  it("names the step that would not open and lists the missing questions", async () => {
    render(<Harness />, { wrapper: Wrapper });

    await clickNext();

    expect(
      screen.getByRole("heading", { name: "Step 1 could not be opened" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "2 questions on “About your initiative” need answers first.",
      ),
    ).toBeInTheDocument();
    expect(linkTexts()).toEqual([
      "What is your initiative about?",
      "Who is it for?",
    ]);
  });

  it("takes focus on the FIRST refusal and on every one after it", async () => {
    // Why this is a focus move and not a live region: attempt two renders
    // exactly what attempt one did, so there is no change for a live region
    // to announce. Focus is the announcement.
    render(<Harness />, { wrapper: Wrapper });

    for (const _attempt of [1, 2, 3]) {
      await clickNext();
      expect(summary()).toHaveFocus();
      summary().blur();
    }
  });

  it("is not a live region — the focus move already announces it", async () => {
    render(<Harness />, { wrapper: Wrapper });

    await clickNext();

    expect(summary()).not.toHaveAttribute("role");
    expect(summary()).not.toHaveAttribute("aria-live");
  });

  it("links land on the field itself, not on its wrapper", async () => {
    render(<Harness />, { wrapper: Wrapper });
    await clickNext();

    await userEvent.click(screen.getByRole("link", { name: "Who is it for?" }));

    expect(screen.getByLabelText("purpose")).toHaveFocus();
  });

  it("lists only what is still missing, and goes away once the jump lands", async () => {
    render(<Harness />, { wrapper: Wrapper });
    await clickNext();

    await userEvent.type(
      screen.getByLabelText("description"),
      "An assistant for case workers",
    );
    await clickNext();

    expect(linkTexts()).toEqual(["Who is it for?"]);
    expect(
      screen.getByText(
        "One question on “About your initiative” needs an answer first.",
      ),
    ).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("purpose"), "Case workers");
    await clickNext();

    expect(
      screen.queryByTestId("wizard-error-summary"),
    ).not.toBeInTheDocument();
  });
});
