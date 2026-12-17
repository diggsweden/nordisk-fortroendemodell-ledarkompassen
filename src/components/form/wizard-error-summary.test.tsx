import { render, screen, waitFor } from "@testing-library/react";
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

/** Rejects whichever field is still empty, on either page. */
const resolver: Resolver<Values> = async (values) => {
  const errors: Record<string, { type: string; message: string }> = {};
  if (!values.description) {
    errors.description = { type: "required", message: "Required" };
  }
  if (!values.purpose) {
    errors.purpose = { type: "required", message: "Required" };
  }
  if (!values.q1) {
    errors.q1 = { type: "required", message: "Required" };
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

/**
 * The summary, something to provoke each kind of refusal, and the fields.
 * No page is hidden here — what is under test is what the summary says and
 * where its links send focus, not the page layout.
 */
function Harness() {
  const { goToPage, currentPage, publishSubmitRefusal } = useWizard();
  const { trigger, getFieldState } = useFormContext<Values>();
  const submit = async () => {
    // What FormContent does on a rejected handleSubmit: every invalid field,
    // whichever page it lives on.
    await trigger();
    const rejected = (["description", "purpose", "q1"] as const).filter(
      (id) => getFieldState(id).invalid,
    );
    publishSubmitRefusal(rejected);
  };
  return (
    <>
      <p data-testid="current-page">{currentPage}</p>
      <WizardErrorSummary fieldConfigs={fieldConfigs} />
      <button type="button" onClick={() => void goToPage(2)}>
        Next
      </button>
      <button type="button" onClick={() => void submit()}>
        Submit
      </button>
      <button
        type="button"
        onClick={() => publishSubmitRefusal([], "The server said no.")}
      >
        Server
      </button>
      {fieldConfigs.map((config) => (
        <FieldInput key={config.id} name={config.id as keyof Values} />
      ))}
    </>
  );
}

function Wrapper({ children }: { children: ReactNode }) {
  // onTouched, as the real form: a rejected field revalidates when the user
  // leaves it, which is what lets the list shrink without another attempt.
  const form = useForm<Values>({
    defaultValues: { description: "", purpose: "", q1: "" },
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

const clickNext = () =>
  userEvent.click(screen.getByRole("button", { name: "Next" }));
const clickSubmit = () =>
  userEvent.click(screen.getByRole("button", { name: "Submit" }));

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

  it("is a region named by its heading and described by its count", async () => {
    // What a screen reader says on focus is then the same everywhere:
    // heading, count line, "region" — instead of whatever a given reader
    // does with a focused generic div.
    render(<Harness />, { wrapper: Wrapper });

    await clickNext();

    expect(summary().tagName).toBe("SECTION");
    expect(summary()).toHaveAccessibleName("Step 1 could not be opened");
    expect(summary()).toHaveAccessibleDescription(
      "2 questions on “About your initiative” need answers first.",
    );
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

  it("drops a field from the list the moment it is fixed, without another attempt", async () => {
    // Derived from live errors, not a snapshot of the refusal: the panel
    // must not keep telling the user about an answer they just gave.
    render(<Harness />, { wrapper: Wrapper });
    await clickNext();
    expect(linkTexts()).toHaveLength(2);

    // Rejected fields revalidate on blur (mode: onTouched), which is what
    // clears the error here.
    await userEvent.type(screen.getByLabelText("description"), "Something");
    await userEvent.tab();

    expect(linkTexts()).toEqual(["Who is it for?"]);

    await userEvent.type(screen.getByLabelText("purpose"), "Someone");
    await userEvent.tab();

    expect(
      screen.queryByTestId("wizard-error-summary"),
    ).not.toBeInTheDocument();
  });

  describe("rejected submit", () => {
    it("says the form could not be submitted and counts every missing answer", async () => {
      render(<Harness />, { wrapper: Wrapper });

      await clickSubmit();

      expect(summary()).toHaveFocus();
      expect(
        screen.getByRole("heading", {
          name: "The form could not be submitted",
        }),
      ).toBeInTheDocument();
      expect(screen.getByText("3 answers are missing.")).toBeInTheDocument();
    });

    it("names the step on each link when the list spans pages", async () => {
      render(<Harness />, { wrapper: Wrapper });

      await clickSubmit();

      // Page 1 is the unnumbered "About" page; page 2 prints as "Step 1" on
      // the stepper, and the summary calls it exactly that.
      expect(linkTexts()).toEqual([
        "About: What is your initiative about?",
        "About: Who is it for?",
        "Step 1: Question one",
      ]);
    });

    it("does not prefix steps when everything missing is on one page", async () => {
      render(<Harness />, { wrapper: Wrapper });
      await userEvent.type(screen.getByLabelText("description"), "A");
      await userEvent.type(screen.getByLabelText("purpose"), "B");

      await clickSubmit();

      expect(linkTexts()).toEqual(["Question one"]);
    });

    it("a link to a field on another page opens that page, focuses the field and keeps the list", async () => {
      render(<Harness />, { wrapper: Wrapper });
      const page = () => screen.getByTestId("current-page").textContent;

      // Reach page 2 legitimately, then break page 1 behind the user's back
      // — the shape a server rejection or an AI edit to a hidden page takes.
      await userEvent.type(screen.getByLabelText("description"), "A");
      await userEvent.type(screen.getByLabelText("purpose"), "B");
      await clickNext();
      expect(page()).toBe("2");
      await userEvent.clear(screen.getByLabelText("description"));

      await clickSubmit();
      expect(linkTexts()).toEqual([
        "About: What is your initiative about?",
        "Step 1: Question one",
      ]);

      await userEvent.click(
        screen.getByRole("link", {
          name: "About: What is your initiative about?",
        }),
      );

      await waitFor(() => expect(page()).toBe("1"));
      await waitFor(() =>
        expect(screen.getByLabelText("description")).toHaveFocus(),
      );
      // Landing on a page normally retires the refusal; following its own
      // link must not, or the user loses the rest of the list.
      expect(summary()).toBeInTheDocument();
      expect(linkTexts()).toEqual([
        "About: What is your initiative about?",
        "Step 1: Question one",
      ]);
    });

    it("carries a form-level error that belongs to no field, with no count line", async () => {
      render(<Harness />, { wrapper: Wrapper });

      await userEvent.click(screen.getByRole("button", { name: "Server" }));

      expect(summary()).toHaveFocus();
      // Most form-level failures happen AFTER the answers were accepted (the
      // analysis, the store). Calling that a rejection, or counting missing
      // answers, sends the user hunting for a bad answer that does not exist
      // — so the failure's own message is the description.
      expect(
        screen.queryByText("The form was rejected."),
      ).not.toBeInTheDocument();
      expect(screen.getByText("The server said no.")).toBeInTheDocument();
      expect(summary()).toHaveAccessibleDescription("The server said no.");
      expect(screen.queryAllByRole("link")).toHaveLength(0);
    });
  });
});
