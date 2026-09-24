import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import {
  type FieldValues,
  type UseFormReturn,
  useFormContext,
} from "react-hook-form";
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

type FormHandle = { current: UseFormReturn<FieldValues> | null };

/** Reach the form instance from inside the providers. */
function CaptureForm({ handle }: { handle: FormHandle }) {
  handle.current = useFormContext();
  return null;
}

/** A value the field's schema accepts, by input type. */
function firstValidValue(config: ResolvedFieldConfig) {
  switch (config.inputType) {
    case "checkbox-group":
      return [config.options[0].value];
    case "radio":
    case "select":
      return config.options[0].value;
    case "checkbox":
      return true;
    default:
      return "seeded";
  }
}

/**
 * Answer every required field on a page.
 *
 * Derived from the field configs rather than hardcoded, so these tests keep
 * working when a page gains or loses a required field — the assumption that
 * ai-risk page 1 had none is exactly what broke them once.
 */
async function satisfyPage(
  handle: FormHandle,
  page: WizardPage,
  configs: ResolvedFieldConfig[],
) {
  await act(async () => {
    for (const id of page.fieldIds) {
      const config = configs.find((candidate) => candidate.id === id);
      if (!config?.required) continue;
      handle.current?.setValue(id, firstValidValue(config));
    }
  });
}

const step = (page: number) =>
  document.querySelector(`[data-step="${page}"]`) as HTMLElement;

/**
 * Render ai-risk and land on the last page, where the submit button lives.
 *
 * Page 1 is answered first because the forward gate validates the page being
 * LEFT, so the stepper jump is only allowed once page 1 is clean. Answered
 * generically from the field configs rather than hardcoded: assuming page 1
 * had nothing required is what broke these tests when `ai-system-type` gained
 * `.min(1)`.
 */
async function renderOnLastPage() {
  const user = userEvent.setup();
  const handle: FormHandle = { current: null };
  const { Wrapper, submitAction } = makeWrapper(
    "ai-risk-assessment",
    aiRiskPages,
  );
  const { container } = render(
    <>
      <FormContent
        fieldConfigs={aiRiskConfigs}
        submitLabel="Send"
        pages={aiRiskPages}
      />
      <CaptureForm handle={handle} />
    </>,
    { wrapper: Wrapper },
  );

  await satisfyPage(handle, aiRiskPages[0], aiRiskConfigs);
  await user.click(step(aiRiskPages.length));
  await screen.findByTestId("wizard-submit");

  return { user, handle, container, submitAction };
}

describe("FormContent submit with invalid off-page fields", () => {
  it("reaches React's submit handler though an off-page required field is empty", async () => {
    const { user, container } = await renderOnLastPage();
    const { form, submits } = formWithSubmitSpy(container);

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
    const { user, submitAction } = await renderOnLastPage();

    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0);

    await user.click(screen.getByTestId("wizard-submit"));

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
    await renderOnLastPage();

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

  it("focuses the rejected text field when Next is blocked", async () => {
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

    await user.click(screen.getByTestId("wizard-next"));

    await waitFor(() => {
      expect(document.activeElement).toHaveAttribute(
        "name",
        hcgPages[0].fieldIds[0],
      );
    });
  });

  it("focuses the rejected checkbox group when Next is blocked", async () => {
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

    // A checkbox group registers no focusable ref, so RHF's own
    // `trigger(..., { shouldFocus: true })` cannot reach it and leaves focus
    // sitting on the Next button the user just pressed.
    await user.click(screen.getByTestId("wizard-next"));

    await waitFor(() => {
      const active = document.activeElement as HTMLElement | null;
      const field = active
        ?.closest("[data-field-wrapper]")
        ?.getAttribute("data-field-wrapper");

      expect(active).not.toHaveAttribute("data-testid", "wizard-next");
      expect(aiRiskPages[0].fieldIds).toContain(field);
    });
  });

  it("lets a stepper jump leave a page with an empty required field", async () => {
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

    // The stepper is a navigator, and gating it guaranteed nothing: skipped
    // pages are never validated, backward moves are always allowed, and the
    // final submit validates everything. So a blocked jump was reachable
    // anyway in two clicks — step 2 to step 1 to step 5 — while the badge was
    // simultaneously advertising that step 5 had errors to go and fix.
    await user.click(step(hcgPages.length));

    await waitFor(() => {
      expect(step(hcgPages.length)).toHaveAttribute("aria-current", "step");
    });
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

  const currentStep = () =>
    Number(
      document
        .querySelector('[data-step][aria-current="step"]')
        ?.getAttribute("data-step"),
    );

  it("stays put when the current page has errors of its own", async () => {
    const { user } = await renderOnLastPage();
    const last = aiRiskPages.length;

    await user.click(screen.getByTestId("wizard-submit"));
    await waitFor(() => expect(erroredSteps().length).toBeGreaterThan(0));

    // Moving someone off a page that is showing them its own errors is worse
    // than leaving them there — earlier pages are still flagged on the
    // stepper for them to visit.
    expect(currentStep()).toBe(last);
    expect(erroredSteps()[0]).toBeLessThan(last);
  });

  it("focuses the first error on the current page when it stays", async () => {
    const { user } = await renderOnLastPage();

    await user.click(screen.getByTestId("wizard-submit"));

    await waitFor(() => {
      const active = document.activeElement as HTMLElement | null;
      const field = active
        ?.closest("[data-field-wrapper]")
        ?.getAttribute("data-field-wrapper");

      expect(active?.closest("[hidden]")).toBeFalsy();
      expect(aiRiskPages[aiRiskPages.length - 1].fieldIds).toContain(field);
    });
  });

  it("moves to the first page holding an error when the current page is clean", async () => {
    const { user, handle } = await renderOnLastPage();
    const last = aiRiskPages.length;

    // Answer the last page too, leaving only earlier pages rejected — now
    // there is nothing to act on where the user is standing.
    await satisfyPage(handle, aiRiskPages[last - 1], aiRiskConfigs);
    await user.click(screen.getByTestId("wizard-submit"));

    await waitFor(() => expect(erroredSteps().length).toBeGreaterThan(0));
    await waitFor(() => expect(currentStep()).toBe(erroredSteps()[0]));
    expect(currentStep()).toBeLessThan(last);
  });

  it("focuses a field on the page it moved to", async () => {
    const { user, handle } = await renderOnLastPage();

    await satisfyPage(
      handle,
      aiRiskPages[aiRiskPages.length - 1],
      aiRiskConfigs,
    );
    await user.click(screen.getByTestId("wizard-submit"));

    await waitFor(() => {
      const active = document.activeElement as HTMLElement | null;
      const landed = aiRiskPages[currentStep() - 1];

      // Asserted through the field wrapper, not the element's `name`: a
      // checkbox group's options are Radix buttons and carry none.
      const field = active
        ?.closest("[data-field-wrapper]")
        ?.getAttribute("data-field-wrapper");

      expect(active?.closest("[hidden]")).toBeFalsy();
      expect(landed.fieldIds).toContain(field);
    });
  });

  it("keeps every page with bad data flagged on the stepper", async () => {
    const { user } = await renderOnLastPage();

    await user.click(screen.getByTestId("wizard-submit"));
    await waitFor(() => expect(erroredSteps().length).toBeGreaterThan(0));

    const flagged = erroredSteps();
    // More than one, or the navigation assertions above would pass for the
    // wrong reason — a stepper narrowed to a single page.
    expect(flagged.length).toBeGreaterThan(1);
    expect(flagged).toContain(aiRiskPages.length);
  });

  it("does not reach the server action", async () => {
    const { user, submitAction } = await renderOnLastPage();

    await user.click(screen.getByTestId("wizard-submit"));
    await waitFor(() => expect(erroredSteps().length).toBeGreaterThan(0));

    expect(submitAction).not.toHaveBeenCalled();
  });
});

/**
 * HCG-48: each numbered step pushes a `formStep` event to the Matomo data
 * layer. Unnumbered pages (HCG's context page) are not steps and push nothing.
 */
describe("wizard step analytics", () => {
  beforeEach(() => {
    delete window._mtm;
  });

  afterEach(() => {
    delete window._mtm;
  });

  const formSteps = () =>
    (window._mtm ?? []).filter(
      (entry) => (entry as { event?: string }).event === "formStep",
    ) as { eventCategory: string; eventAction: string }[];

  function renderWizard(formId: string) {
    const [configs, pages] =
      formId === "hcg-self-assessment"
        ? [hcgConfigs, hcgPages]
        : [aiRiskConfigs, aiRiskPages];
    const { Wrapper } = makeWrapper(formId, pages);
    const view = render(
      <FormContent fieldConfigs={configs} submitLabel="Send" pages={pages} />,
      { wrapper: Wrapper },
    );
    return { ...view, pages, user: userEvent.setup() };
  }

  it("pushes the first step on load when it is numbered", () => {
    renderWizard("ai-risk-assessment");

    expect(formSteps()).toEqual([
      expect.objectContaining({
        eventCategory: "Step 1",
        eventAction: aiRiskPages[0].title,
      }),
    ]);
  });

  it("pushes nothing for an unnumbered page", () => {
    renderWizard("hcg-self-assessment");

    expect(hcgPages[0].numberedIndex).toBeNull();
    expect(formSteps()).toEqual([]);
  });

  it("numbers steps as the user sees them, not by wizard page", async () => {
    const { user } = renderWizard("hcg-self-assessment");

    await user.click(step(2));

    await waitFor(() => {
      expect(formSteps()).toEqual([
        expect.objectContaining({
          eventCategory: "Step 1",
          eventAction: hcgPages[1].title,
        }),
      ]);
    });
  });

  it("pushes once per landing, again on returning to a step", async () => {
    const { user, rerender, pages } = renderWizard("ai-risk-assessment");

    await user.click(step(2));
    await waitFor(() => expect(formSteps()).toHaveLength(2));
    rerender(
      <FormContent
        fieldConfigs={aiRiskConfigs}
        submitLabel="Send"
        pages={pages}
      />,
    );
    await user.click(step(1));

    await waitFor(() => {
      expect(formSteps().map((e) => e.eventCategory)).toEqual([
        "Step 1",
        "Step 2",
        "Step 1",
      ]);
    });
  });
});
