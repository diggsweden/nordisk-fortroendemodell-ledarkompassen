import { render, screen, within } from "@testing-library/react";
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
    render(
      <>
        <WizardPageIndicator />
        <WizardControls submitButton={<Button type="submit">Send</Button>} />
      </>,
      { wrapper: Wrapper },
    );
    scrollIntoView.mockClear();

    // Pages are opened by advancing onto them, so step 3 is reached via Next.
    await userEvent.click(screen.getByTestId("wizard-next"));
    await userEvent.click(screen.getByTestId("wizard-next"));

    const step3 = document.querySelector('[data-step="3"]') as HTMLElement;
    expect(step3).toHaveAttribute("aria-current", "step");
    expect(scrollIntoView).toHaveBeenCalledWith(CENTERED);
    expect(scrollIntoView.mock.instances.at(-1)).toBe(step3);
  });

  it("offers only the pages already reached", async () => {
    render(
      <>
        <WizardPageIndicator />
        <WizardControls submitButton={<Button type="submit">Send</Button>} />
      </>,
      { wrapper: Wrapper },
    );
    const steps = () =>
      [...document.querySelectorAll("[data-step]")] as HTMLElement[];

    // Unreached steps are content, not controls: no button, no tab stop,
    // neither disabled nor aria-disabled (both would claim a control that is
    // merely unavailable). Still in reading order with their status.
    expect(steps()[0].tagName).toBe("BUTTON");
    expect(steps()[1].tagName).not.toBe("BUTTON");
    expect(steps()[2].tagName).not.toBe("BUTTON");
    expect(steps()[2]).not.toHaveAttribute("aria-disabled");
    expect(steps()[2].textContent).toContain("notReached");
    expect(
      within(screen.getByRole("navigation")).getAllByRole("button"),
    ).toHaveLength(1);

    await userEvent.click(steps()[2]);
    expect(steps()[0]).toHaveAttribute("aria-current", "step");

    // Advance twice, then every step is a button and the stepper may take
    // the user back and forth.
    await userEvent.click(screen.getByTestId("wizard-next"));
    await userEvent.click(screen.getByTestId("wizard-next"));
    expect(steps()[2]).toHaveAttribute("aria-current", "step");
    expect(steps()[1].tagName).toBe("BUTTON");
    expect(
      within(screen.getByRole("navigation")).getAllByRole("button"),
    ).toHaveLength(3);

    await userEvent.click(steps()[0]);
    expect(steps()[0]).toHaveAttribute("aria-current", "step");
    await userEvent.click(steps()[2]);
    expect(steps()[2]).toHaveAttribute("aria-current", "step");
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
