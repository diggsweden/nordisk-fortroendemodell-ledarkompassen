import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { FormProvider, type Resolver, useForm } from "react-hook-form";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";

import { WizardProvider } from "@/hooks/use-wizard";
import type { WizardPage } from "@/lib/form-wizard";
import { Button } from "../ui/button";
import { WizardControls, WizardPageIndicator } from "./wizard-nav";

const pages: WizardPage[] = [1, 2, 3].map((page) => ({
  page,
  title: `Page ${page}`,
  numberedIndex: page === 1 ? null : page - 1,
  numberedTotal: 2,
  sections: [
    {
      key: `s.${page}`,
      title: `Page ${page}`,
      numbered: page !== 1,
      fieldIds: [`f${page}`],
    },
  ],
  fieldIds: [`f${page}`],
}));

type Values = { f1: string; f2: string; f3: string };

const passingResolver: Resolver<Values> = async (values) => ({
  values,
  errors: {} as Record<string, never>,
});

function Wrapper({ children }: { children: ReactNode }) {
  const form = useForm<Values>({
    defaultValues: { f1: "", f2: "", f3: "" },
    resolver: passingResolver,
  });
  return (
    <FormProvider {...form}>
      <WizardProvider pages={pages}>{children}</WizardProvider>
    </FormProvider>
  );
}

/**
 * happy-dom has no layout or scrolling, so the stepper's auto-scroll can only
 * be asserted through the scrollIntoView call it makes — the centering itself
 * is the browser's job (`inline: "center"`).
 */
let scrollIntoView: Mock<(options?: boolean | ScrollIntoViewOptions) => void>;

const CENTERED = {
  inline: "center",
  block: "nearest",
  behavior: "smooth",
};

beforeEach(() => {
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WizardPageIndicator", () => {
  it("scrolls the active step into horizontal view on mount", () => {
    render(<WizardPageIndicator />, { wrapper: Wrapper });

    expect(scrollIntoView).toHaveBeenCalledWith(CENTERED);
    expect(scrollIntoView.mock.instances.at(-1)).toHaveAttribute(
      "aria-current",
      "step",
    );
  });

  it("scrolls the newly active step into view after navigating", async () => {
    render(<WizardPageIndicator />, { wrapper: Wrapper });
    scrollIntoView.mockClear();

    const step3 = screen.getAllByRole("button")[2];
    await userEvent.click(step3);

    expect(step3).toHaveAttribute("aria-current", "step");
    expect(scrollIntoView).toHaveBeenCalledWith(CENTERED);
    expect(scrollIntoView.mock.instances.at(-1)).toBe(step3);
  });

  it("scrolls instantly under prefers-reduced-motion", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );

    render(<WizardPageIndicator />, { wrapper: Wrapper });

    expect(scrollIntoView).toHaveBeenCalledWith({
      ...CENTERED,
      behavior: "auto",
    });
  });
});

describe("WizardControls", () => {
  it("remounts the button when Next becomes Submit", async () => {
    render(
      <WizardControls submitButton={<Button type="submit">Send</Button>} />,
      { wrapper: Wrapper },
    );

    // Page 3 of 3 is the last page, where the submit button replaces Next.
    const next = screen.getByTestId("wizard-next");
    await userEvent.click(next);
    await userEvent.click(screen.getByTestId("wizard-next"));

    const submit = screen.getByText("Send");
    // Reusing the node would leave the just-pressed button as a live submit
    // control under the cursor, where a key repeat submits the whole form.
    expect(submit).not.toBe(next);
    expect(next).not.toBeInTheDocument();
  });
});
