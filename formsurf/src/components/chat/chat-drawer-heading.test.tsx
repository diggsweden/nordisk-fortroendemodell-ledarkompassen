import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import { useWizard, WizardProvider } from "@/hooks/use-wizard";
import type { WizardPage } from "@/lib/form-wizard";
import en from "@/messages/en.json";
import { ChatDrawerHeading } from "./chat-drawer-heading";

// The global next-intl stub in vitest.setup.ts returns the key and drops
// interpolation values. This heading is built entirely out of values, so stub
// a translator here that actually substitutes them.
vi.mock("next-intl", () => ({
  useTranslations:
    (namespace: string) => (key: string, values?: Record<string, unknown>) => {
      if (namespace === "forms" && key === "numbering.principle") {
        return `Principle ${String(values?.index)}`;
      }
      if (namespace === "chat" && key === "contextHeading") {
        return `${String(values?.label)} — ${String(values?.title)}`;
      }
      return key;
    },
}));

function page(
  pageNumber: number,
  title: string,
  numberedIndex: number | null,
): WizardPage {
  const fieldIds = [`f${pageNumber}`];
  return {
    page: pageNumber,
    title,
    numberedIndex,
    numberedTotal: 2,
    sections: [
      {
        key: `s.${pageNumber}`,
        title,
        numbered: numberedIndex !== null,
        fieldIds,
      },
    ],
    fieldIds,
  };
}

/** Jumps the wizard to a page on click — WizardProvider always starts at 1. */
function GoTo({ to }: { to: number }) {
  const { goToPage } = useWizard();
  return (
    <button type="button" onClick={() => void goToPage(to)}>
      go
    </button>
  );
}

function renderHeading(pages: WizardPage[] | null, children?: ReactNode) {
  function Tree() {
    const form = useForm({ defaultValues: { f1: "", f2: "" } });
    return (
      <FormProvider {...form}>
        <WizardProvider pages={pages}>
          <ChatDrawerHeading title="AI Assistant" />
          {children}
        </WizardProvider>
      </FormProvider>
    );
  }
  return render(<Tree />);
}

describe("ChatDrawerHeading", () => {
  it("shows the principle line when a numbered page is active", () => {
    renderHeading([page(1, "Communicate clearly", 1)]);

    expect(
      screen.getByRole("heading", { name: "AI Assistant" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Principle 1 — Communicate clearly"),
    ).toBeInTheDocument();
  });

  it("shows only the neutral title on an unnumbered page", () => {
    renderHeading([page(1, "About your initiative", null)]);

    expect(
      screen.getByRole("heading", { name: "AI Assistant" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Principle/)).not.toBeInTheDocument();
  });

  it("shows only the neutral title when there is no wizard", () => {
    renderHeading(null);

    expect(
      screen.getByRole("heading", { name: "AI Assistant" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Principle/)).not.toBeInTheDocument();
  });

  it("follows the active page across navigation", async () => {
    renderHeading(
      [
        page(1, "About your initiative", null),
        page(2, "Communicate clearly", 1),
      ],
      <GoTo to={2} />,
    );

    expect(screen.queryByText(/Principle/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "go" }));

    expect(
      await screen.findByText("Principle 1 — Communicate clearly"),
    ).toBeInTheDocument();
  });

  // The mock above substitutes values itself, so it cannot catch the real
  // catalogue drifting away from the placeholder names the component passes.
  // `en` stands in for all six locales — they share the same placeholders.
  it("matches the placeholder names in the real message catalogue", () => {
    expect(en.chat.contextHeading).toContain("{label}");
    expect(en.chat.contextHeading).toContain("{title}");
    expect(en.forms.numbering.principle).toContain("{index}");
  });
});
