import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { WizardProvider } from "@/hooks/use-wizard";
import { prepareFieldConfigs, prepareWizardPages } from "@/lib/form-utils";
import type { WizardPage } from "@/lib/form-wizard";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";
import { FormContent } from "./form-content";
import { FormContextProviders } from "./form-context-providers";

// The global next-intl stub (vitest.setup.ts) returns a bare key-passthrough
// function; SubmissionProgressModal calls `t.raw("statusLines")` and expects a
// list. Same passthrough, plus the `raw` these tests need — they assert
// structure and behaviour, never copy.
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  const t = ((key: string) => key) as ((key: string) => string) & {
    raw: (key: string) => unknown;
  };
  t.raw = () => [];
  return {
    useTranslations: () => t,
    useLocale: () => "en",
    useMessages: () => ({}),
    // prepareFieldConfigs resolves real field labels through this.
    createTranslator: actual.createTranslator,
  };
});

/**
 * Off-page validation: every page stays MOUNTED, inactive ones carrying a
 * real `hidden` attribute (see WizardPages). The browser's own constraint
 * validation walks every control in the <form>, hidden ones included, and it
 * runs BEFORE the submit event — so an empty `required` field on an
 * off-screen page aborts the submission outright. It cannot show its bubble
 * or move focus into a hidden subtree, so the abort is silent: React never
 * sees the click, no resolver runs, and nothing renders.
 *
 * The wizard's forward gate does not prevent this. `goToPage` validates only
 * the page being LEFT, so a stepper jump skips every page in between. On
 * ai-risk-assessment page 1 (`sections.general`) is four optional text
 * fields — nothing required — so jumping straight from it to the last page
 * is legal and lands on the submit button with ~26 empty required radio
 * groups sitting in `[hidden]` sections.
 *
 * `noValidate` on the <form> is what keeps the submit reaching React;
 * `required` stays on the fields, since the attribute carries the obligatory
 * status to assistive tech, and RHF + Zod own the actual validation.
 */

let aiRiskConfigs: ResolvedFieldConfig[];
let aiRiskPages: WizardPage[];
let hcgConfigs: ResolvedFieldConfig[];
let hcgPages: WizardPage[];

beforeAll(async () => {
  aiRiskConfigs = await prepareFieldConfigs("ai-risk-assessment", "en");
  aiRiskPages = (await prepareWizardPages(
    "ai-risk-assessment",
    "en",
  )) as WizardPage[];
  hcgConfigs = await prepareFieldConfigs("hcg-self-assessment", "en");
  hcgPages = (await prepareWizardPages(
    "hcg-self-assessment",
    "en",
  )) as WizardPage[];
});

// happy-dom has no layout: getBoundingClientRect returns zeroes and
// scrollIntoView is absent, so the landing-scroll effect needs both stubbed.
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeWrapper(formId: string, pages: WizardPage[] | null) {
  const submitAction = vi.fn(async () => ({ success: false }));
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <FormContextProviders submitAction={submitAction} formId={formId}>
      <WizardProvider pages={pages}>{children}</WizardProvider>
    </FormContextProviders>
  );
  return { Wrapper, submitAction };
}

/** The rendered <form>, plus a spy on every submit event that reaches it. */
function formWithSubmitSpy(container: HTMLElement) {
  const form = container.querySelector("form") as HTMLFormElement;
  const submits = vi.fn((event: Event) => event.preventDefault());
  form.addEventListener("submit", submits);
  return { form, submits };
}

const step = (page: number) =>
  document.querySelector(`[data-step="${page}"]`) as HTMLElement;

describe("FormContent submit with invalid off-page fields", () => {
  it("reaches React's submit handler though an off-page required field is empty", async () => {
    const user = userEvent.setup();
    const { Wrapper } = makeWrapper("ai-risk-assessment", aiRiskPages);
    const { container } = render(
      <FormContent
        fieldConfigs={aiRiskConfigs}
        submitLabel="Send"
        pages={aiRiskPages}
      />,
      { wrapper: Wrapper },
    );
    const { form, submits } = formWithSubmitSpy(container);

    // Page 1 has no required fields, so the forward gate lets the jump
    // through and the submit button appears on the last page.
    await user.click(step(aiRiskPages.length));
    expect(await screen.findByTestId("wizard-submit")).toBeInTheDocument();

    // The precondition the bug needs. A browser reports only the FIRST
    // invalid control in tree order, so it is that one being unreachable —
    // inside a hidden page, unfocusable, un-annotatable — that turns the
    // abort into silence. Later invalid controls on the visible page never
    // get a turn.
    expect(form.checkValidity()).toBe(false);
    const invalid = [...form.elements].filter(
      (element): element is HTMLInputElement =>
        "checkValidity" in element &&
        !(element as HTMLInputElement).checkValidity(),
    );
    expect(invalid.length).toBeGreaterThan(0);
    expect(invalid[0].closest("[hidden]")).not.toBeNull();

    await user.click(screen.getByTestId("wizard-submit"));

    expect(submits).toHaveBeenCalled();
  });

  it("shows the failure instead of staying silent", async () => {
    const user = userEvent.setup();
    const { Wrapper, submitAction } = makeWrapper(
      "ai-risk-assessment",
      aiRiskPages,
    );
    render(
      <FormContent
        fieldConfigs={aiRiskConfigs}
        submitLabel="Send"
        pages={aiRiskPages}
      />,
      { wrapper: Wrapper },
    );

    await user.click(step(aiRiskPages.length));
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0);

    await user.click(await screen.findByTestId("wizard-submit"));

    // RHF ran and rejected: the empty required fields now carry rendered
    // error messages, and the server action was never reached.
    await waitFor(() => {
      expect(
        document.querySelectorAll('[role="alert"]').length,
      ).toBeGreaterThan(0);
    });
    expect(submitAction).not.toHaveBeenCalled();
  });

  it("keeps required on the off-page fields", async () => {
    const user = userEvent.setup();
    const { Wrapper } = makeWrapper("ai-risk-assessment", aiRiskPages);
    render(
      <FormContent
        fieldConfigs={aiRiskConfigs}
        submitLabel="Send"
        pages={aiRiskPages}
      />,
      { wrapper: Wrapper },
    );

    await user.click(step(aiRiskPages.length));

    // Dropping the attribute would also silence the browser, but it strips
    // the obligatory status from assistive tech — not an acceptable fix.
    const hiddenRequired = document.querySelectorAll(
      "[hidden] [required], [hidden][required]",
    );
    expect(hiddenRequired.length).toBeGreaterThan(0);
  });
});

describe("FormContent native validation", () => {
  it("opts out of browser constraint validation on the wizard layout", () => {
    const { Wrapper } = makeWrapper("ai-risk-assessment", aiRiskPages);
    const { container } = render(
      <FormContent
        fieldConfigs={aiRiskConfigs}
        submitLabel="Send"
        pages={aiRiskPages}
      />,
      { wrapper: Wrapper },
    );

    expect(container.querySelector("form")).toHaveAttribute("novalidate");
  });

  it("opts out of browser constraint validation on the single-page layout", () => {
    const { Wrapper } = makeWrapper("hcg-self-assessment", null);
    const { container } = render(
      <FormContent fieldConfigs={hcgConfigs} submitLabel="Send" />,
      { wrapper: Wrapper },
    );

    expect(container.querySelector("form")).toHaveAttribute("novalidate");
  });
});

describe("wizard forward gate", () => {
  it("still blocks Next while the current page has an empty required field", async () => {
    const user = userEvent.setup();
    const { Wrapper } = makeWrapper("hcg-self-assessment", hcgPages);
    render(
      <FormContent
        fieldConfigs={hcgConfigs}
        submitLabel="Send"
        pages={hcgPages}
      />,
      { wrapper: Wrapper },
    );

    // HCG page 1 (`sections.context`) holds all three required textareas, so
    // no forward move off it may succeed while they are empty. Dropping
    // native validation must not loosen this.
    await user.click(screen.getByTestId("wizard-next"));

    await waitFor(() => {
      expect(step(1)).toHaveAttribute("aria-current", "step");
    });
  });

  it("still blocks a stepper jump off a page with an empty required field", async () => {
    const user = userEvent.setup();
    const { Wrapper } = makeWrapper("hcg-self-assessment", hcgPages);
    render(
      <FormContent
        fieldConfigs={hcgConfigs}
        submitLabel="Send"
        pages={hcgPages}
      />,
      { wrapper: Wrapper },
    );

    await user.click(step(hcgPages.length));

    await waitFor(() => {
      expect(step(1)).toHaveAttribute("aria-current", "step");
    });
    expect(screen.queryByTestId("wizard-submit")).not.toBeInTheDocument();
  });
});

/**
 * A rejected submit must land the user somewhere they can act. RHF's own
 * focus management cannot do it here: `_focusInput` stops at the first
 * errored field whose ref exposes `focus`, and `handleSubmit` scopes that
 * walk to every mounted field in register order — so on a wizard it reaches
 * an off-page field, calls focus() into a `hidden` subtree where it is a
 * no-op, and stops. The attempt is spent and no visible field receives it.
 * (`trigger(names, { shouldFocus })` takes the same path but scoped to the
 * names passed, which is why the forward gate focuses correctly.)
 *
 * So FormContent navigates on rejection. The stepper is deliberately NOT
 * narrowed to match: its badges read `useFormState().errors`, which is
 * page-agnostic, so every page holding bad data stays flagged while the user
 * is moved to the first one.
 */
describe("FormContent submit rejection recovery", () => {
  /** Steps whose sr-only status reports errors, lowest page first. */
  const erroredSteps = () =>
    [...document.querySelectorAll("[data-step]")]
      .filter((el) => el.textContent?.includes("hasErrors"))
      .map((el) => Number(el.getAttribute("data-step")))
      .sort((a, b) => a - b);

  async function submitFromLastPage() {
    const user = userEvent.setup();
    const { Wrapper, submitAction } = makeWrapper(
      "ai-risk-assessment",
      aiRiskPages,
    );
    render(
      <FormContent
        fieldConfigs={aiRiskConfigs}
        submitLabel="Send"
        pages={aiRiskPages}
      />,
      { wrapper: Wrapper },
    );

    await user.click(step(aiRiskPages.length));
    await user.click(await screen.findByTestId("wizard-submit"));
    await waitFor(() => expect(erroredSteps().length).toBeGreaterThan(0));
    return { submitAction };
  }

  it("moves to the first page holding an error", async () => {
    await submitFromLastPage();

    // Relational, not a hardcoded page: whichever page the stepper flags
    // first is the one the user must be shown.
    await waitFor(() => {
      expect(step(erroredSteps()[0])).toHaveAttribute("aria-current", "step");
    });
    expect(step(aiRiskPages.length)).not.toHaveAttribute("aria-current");
  });

  it("keeps every page with bad data flagged on the stepper", async () => {
    await submitFromLastPage();

    const flagged = erroredSteps();
    // More than one, or the "first page" assertion above would pass for the
    // wrong reason — a stepper narrowed to the landed page.
    expect(flagged.length).toBeGreaterThan(1);
    expect(flagged).toContain(aiRiskPages.length);
  });

  it("focuses a field on the page it moved to", async () => {
    await submitFromLastPage();

    await waitFor(() => {
      const active = document.activeElement as HTMLInputElement | null;
      const landed = aiRiskPages[erroredSteps()[0] - 1];

      expect(active?.closest("[hidden]")).toBeFalsy();
      expect(landed.fieldIds).toContain(active?.name);
    });
  });

  it("does not reach the server action", async () => {
    const { submitAction } = await submitFromLastPage();

    expect(submitAction).not.toHaveBeenCalled();
  });
});
