import { act, render, screen, waitFor, within } from "@testing-library/react";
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
 * The wizard's forward gate makes this rare but not impossible. Every page
 * is opened by advancing onto it, validating the page being left, so a
 * user cannot reach the submit button past an empty required field — but a
 * field on a hidden page can still be emptied behind their back (an AI edit,
 * or a server that disagrees with the client), which is what these tests
 * simulate by clearing page 1 after the last page has been reached.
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

type SubmitResult = {
  success: boolean;
  errors?: Record<string, string[] | undefined>;
  analysisError?: string;
  message?: string;
};

function makeWrapper(
  formId: string,
  pages: WizardPage[] | null,
  submitResult: SubmitResult = { success: false },
) {
  const submitAction = vi.fn(async () => submitResult);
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

/**
 * Empty every required field on a page — the AI-edit / server-disagreement
 * analogue, since the user cannot do this to a hidden page themselves.
 */
async function breakPage(
  handle: FormHandle,
  page: WizardPage,
  configs: ResolvedFieldConfig[],
) {
  await act(async () => {
    for (const id of page.fieldIds) {
      const config = configs.find((candidate) => candidate.id === id);
      if (!config?.required) continue;
      handle.current?.setValue(
        id,
        config.inputType === "checkbox-group"
          ? []
          : config.inputType === "checkbox"
            ? false
            : "",
      );
    }
  });
}

const step = (page: number) =>
  document.querySelector(`[data-step="${page}"]`) as HTMLElement;

/**
 * The page renderOnLastPage breaks when asked to. Page 2, not 1: page 1's only
 * required field is a checkbox group whose Radix options carry no native
 * `required`, and the native-validation tests need a natively invalid control
 * inside a hidden page. Page 2 is all required radios.
 */
const BROKEN_PAGE = 2;

/** Ids of the required fields on a page, in schema order. */
const requiredIds = (page: WizardPage) =>
  page.fieldIds.filter(
    (id) => aiRiskConfigs.find((config) => config.id === id)?.required,
  );

/**
 * Render ai-risk and land on the last page, where the submit button lives.
 *
 * Advances one page at a time: the forward gate validates the page being
 * LEFT and the stepper offers only pages already reached, so this is the
 * only way there. Every page before the last is answered generically from
 * the field configs rather than hardcoded; the last page is left as it is.
 *
 * `breakPage` then empties that page's required fields again, leaving errors
 * on a hidden page for the submit to find.
 */
async function renderOnLastPage(options?: {
  breakPage?: number;
  submitResult?: SubmitResult;
}) {
  const user = userEvent.setup();
  const handle: FormHandle = { current: null };
  const { Wrapper, submitAction } = makeWrapper(
    "ai-risk-assessment",
    aiRiskPages,
    options?.submitResult,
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

  for (let index = 0; index < aiRiskPages.length - 1; index++) {
    await satisfyPage(handle, aiRiskPages[index], aiRiskConfigs);
    await user.click(screen.getByTestId("wizard-next"));
    await waitFor(() => {
      expect(step(index + 2)).toHaveAttribute("aria-current", "step");
    });
  }
  await screen.findByTestId("wizard-submit");

  if (options?.breakPage) {
    await breakPage(handle, aiRiskPages[options.breakPage - 1], aiRiskConfigs);
  }

  return { user, handle, container, submitAction };
}

describe("FormContent submit with invalid off-page fields", () => {
  it("reaches React's submit handler though an off-page required field is empty", async () => {
    const { user, container } = await renderOnLastPage({
      breakPage: BROKEN_PAGE,
    });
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
    const { user, submitAction } = await renderOnLastPage({
      breakPage: BROKEN_PAGE,
    });

    expect(document.querySelectorAll("[data-field-error]")).toHaveLength(0);

    await user.click(screen.getByTestId("wizard-submit"));

    // RHF ran and rejected: the empty required fields now carry rendered
    // error messages, and the server action was never reached.
    await waitFor(() => {
      expect(
        document.querySelectorAll("[data-field-error]").length,
      ).toBeGreaterThan(0);
    });
    expect(submitAction).not.toHaveBeenCalled();
  });

  it("keeps required on the off-page fields", async () => {
    await renderOnLastPage({ breakPage: BROKEN_PAGE });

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

describe("blur validation announcement", () => {
  // The field's own message is not a live region (see FieldError); a
  // required field left empty is announced through ONE polite status region
  // at the form root instead. Both layouts carry it.
  it("announces a required field left empty, on the wizard layout", async () => {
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
    const textarea = document.querySelector(
      '[data-field-wrapper="project-description"] textarea',
    ) as HTMLElement;

    await user.click(textarea);
    await user.tab();

    // Passthrough translator: the composed string renders as its key.
    await waitFor(() =>
      expect(screen.getByTestId("field-error-announcer")).toHaveTextContent(
        "errorAnnouncement",
      ),
    );
  });

  it("announces a required field left empty, on the single-page layout", async () => {
    const user = userEvent.setup();
    const { Wrapper } = makeWrapper("hcg-self-assessment", null);
    render(<FormContent fieldConfigs={hcgConfigs} submitLabel="Send" />, {
      wrapper: Wrapper,
    });
    const textarea = document.querySelector(
      '[data-field-wrapper="project-description"] textarea',
    ) as HTMLElement;

    await user.click(textarea);
    await user.tab();

    await waitFor(() =>
      expect(screen.getByTestId("field-error-announcer")).toHaveTextContent(
        "errorAnnouncement",
      ),
    );
  });
});

describe("single-page layout rejection", () => {
  // No wizard, so nothing is hidden and there is no summary: the first
  // rejected field is where the user lands, for a client and a server
  // rejection alike.
  it("focuses the field the server rejected", async () => {
    const user = userEvent.setup();
    const rejectedId = aiRiskConfigs.find((c) => c.required)?.id as string;
    const handle: FormHandle = { current: null };
    const { Wrapper, submitAction } = makeWrapper("ai-risk-assessment", null, {
      success: false,
      errors: { [rejectedId]: ["The server rejected this answer."] },
    });
    render(
      <>
        <FormContent fieldConfigs={aiRiskConfigs} submitLabel="Send" />
        <CaptureForm handle={handle} />
      </>,
      { wrapper: Wrapper },
    );
    // Every page's fields are on this one page; answer them all so the
    // client resolver lets the submit through to the server.
    for (const page of aiRiskPages) {
      await satisfyPage(handle, page, aiRiskConfigs);
    }

    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(submitAction).toHaveBeenCalled());
    await waitFor(() => {
      expect(
        document.activeElement
          ?.closest("[data-field-wrapper]")
          ?.getAttribute("data-field-wrapper"),
      ).toBe(rejectedId);
    });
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

  it("focuses the error summary when Next is blocked", async () => {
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

    // The summary, not the first rejected field: it is the only thing on the
    // page that says WHICH step would not open and how much is left to do.
    await waitFor(() => {
      expect(screen.getByTestId("wizard-error-summary")).toHaveFocus();
    });
    expect(
      within(screen.getByTestId("wizard-error-summary")).getAllByRole("link"),
    ).not.toHaveLength(0);
  });

  it("lists the rejected checkbox group in the summary when Next is blocked", async () => {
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
    // `trigger(..., { shouldFocus: true })` could not reach it and left focus
    // sitting on the Next button the user just pressed. The summary reaches
    // it by field id, and every rejected field gets a line, not just the
    // first one.
    await user.click(screen.getByTestId("wizard-next"));

    const summary = await screen.findByTestId("wizard-error-summary");
    await waitFor(() => {
      expect(summary).toHaveFocus();
    });

    const labelsOnPageOne = aiRiskPages[0].fieldIds.map(
      (id) => aiRiskConfigs.find((config) => config.id === id)?.label,
    );
    const listed = within(summary)
      .getAllByRole("link")
      .map((link) => link.textContent);

    expect(listed).not.toHaveLength(0);
    for (const label of listed) {
      expect(labelsOnPageOne).toContain(label);
    }
  });

  it("does not let the stepper jump past the pages already reached", async () => {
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

    // A page is opened by advancing onto it. An earlier revision let the
    // stepper jump anywhere because a gate that only checked the page being
    // left "guaranteed nothing" — the reach cap is what makes it hold: no
    // page below the current one is ever unvalidated. Unreached steps are
    // not controls at all.
    expect(step(hcgPages.length).tagName).not.toBe("BUTTON");
    await user.click(step(hcgPages.length));

    expect(step(1)).toHaveAttribute("aria-current", "step");
    expect(
      screen.queryByTestId("wizard-error-summary"),
    ).not.toBeInTheDocument();
  });
});

/**
 * A rejected submit must land the user somewhere they can act, and on a
 * wizard the rejected fields may be anywhere: with the reach cap a client
 * rejection can only involve the last page, but a server rejection or an AI
 * edit to a hidden page can flag any of them. RHF's own focus management
 * (`shouldFocusError`, off) would walk every mounted field in register order
 * and stop at the first errored one — often inside a `hidden` subtree, where
 * focus() is a no-op and the attempt is spent.
 *
 * So the error summary takes focus and lists every rejected field by step,
 * each linked to its control; following a link opens that field's page. The
 * user is NOT moved off the page they submitted from: its own errors are on
 * screen, and the summary is what says where the rest are. The stepper's
 * badges read `useFormState().errors` and keep every flagged page visible.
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

  const summary = () => screen.getByTestId("wizard-error-summary");

  it("focuses the error summary and stays on the page that was submitted", async () => {
    const { user } = await renderOnLastPage({ breakPage: BROKEN_PAGE });
    const last = aiRiskPages.length;

    await user.click(screen.getByTestId("wizard-submit"));

    await waitFor(() => expect(summary()).toHaveFocus());
    // Moving someone off a page that is showing them its own errors is worse
    // than leaving them there — the summary lists the rest.
    expect(currentStep()).toBe(last);
    expect(erroredSteps()).toContain(BROKEN_PAGE);
    expect(erroredSteps()).toContain(last);
  });

  it("lists every rejected field and names the step for fields on other pages", async () => {
    const { user } = await renderOnLastPage({ breakPage: BROKEN_PAGE });
    await user.click(screen.getByTestId("wizard-submit"));
    await waitFor(() => expect(summary()).toHaveFocus());

    const links = within(summary()).getAllByRole("link");
    // Everything required on the broken page and on the (unanswered) last
    // page is rejected; nothing else is.
    const rejectedIds = [
      ...requiredIds(aiRiskPages[BROKEN_PAGE - 1]),
      ...requiredIds(aiRiskPages[aiRiskPages.length - 1]),
    ];
    expect(links).toHaveLength(rejectedIds.length);

    // The list spans two pages, so every item names its step. The passthrough
    // translator renders the composed string as its key; the real copy is
    // asserted in wizard-error-summary.test with real messages.
    for (const link of links) {
      expect(link.textContent).toBe("errorSummary.fieldOnStep");
    }
    // Each link still points at its own field.
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      rejectedIds.map((id) => `#field-${id}`),
    );
  });

  it("a link to a field on a hidden page opens that page and focuses the field", async () => {
    const { user } = await renderOnLastPage({ breakPage: BROKEN_PAGE });
    await user.click(screen.getByTestId("wizard-submit"));
    await waitFor(() => expect(summary()).toHaveFocus());

    // Links are rendered in the order the fields were rejected, which is
    // register order — the broken page comes first. Its first link points at
    // the first required field on that page.
    const hiddenField = requiredIds(aiRiskPages[BROKEN_PAGE - 1])[0];
    const link = within(summary()).getAllByRole("link")[0];
    expect(link).toHaveAttribute("href", `#field-${hiddenField}`);

    await user.click(link);

    await waitFor(() => expect(currentStep()).toBe(BROKEN_PAGE));
    await waitFor(() => {
      const active = document.activeElement as HTMLElement | null;
      // Asserted through the field wrapper, not the element's `name`: a
      // checkbox group's options are Radix buttons and carry none.
      expect(active?.closest("[hidden]")).toBeFalsy();
      expect(
        active
          ?.closest("[data-field-wrapper]")
          ?.getAttribute("data-field-wrapper"),
      ).toBe(hiddenField);
    });
    // Working through the list must not retire it.
    expect(screen.getByTestId("wizard-error-summary")).toBeInTheDocument();
  });

  it("keeps every page with bad data flagged on the stepper", async () => {
    const { user } = await renderOnLastPage({ breakPage: BROKEN_PAGE });

    await user.click(screen.getByTestId("wizard-submit"));
    await waitFor(() => expect(erroredSteps().length).toBeGreaterThan(0));

    const flagged = erroredSteps();
    expect(flagged.length).toBeGreaterThan(1);
    expect(flagged).toContain(aiRiskPages.length);
  });

  it("does not reach the server action", async () => {
    const { user, submitAction } = await renderOnLastPage();

    await user.click(screen.getByTestId("wizard-submit"));
    await waitFor(() => expect(erroredSteps().length).toBeGreaterThan(0));

    expect(submitAction).not.toHaveBeenCalled();
  });

  it("shows a server rejection in the same summary, linked to its field", async () => {
    // Same schema on both sides, so this is the tamper / divergence case —
    // rare, and exactly where a silent teleport would be worst.
    const rejectedId = aiRiskPages[0].fieldIds.find(
      (id) => aiRiskConfigs.find((c) => c.id === id)?.required,
    ) as string;
    const { user, handle } = await renderOnLastPage({
      submitResult: {
        success: false,
        errors: { [rejectedId]: ["The server rejected this answer."] },
      },
    });
    await satisfyPage(
      handle,
      aiRiskPages[aiRiskPages.length - 1],
      aiRiskConfigs,
    );

    await user.click(screen.getByTestId("wizard-submit"));

    await waitFor(() => expect(summary()).toHaveFocus());
    const label = aiRiskConfigs.find((c) => c.id === rejectedId)?.label;
    expect(
      within(summary()).getByRole("link", { name: String(label) }),
    ).toBeInTheDocument();
    expect(erroredSteps()).toEqual([1]);
    // The message itself sits with the field, in its (hidden) page.
    expect(
      document.querySelector(
        `[data-field-wrapper="${rejectedId}"] [data-field-error]`,
      )?.textContent,
    ).toBe("The server rejected this answer.");
  });

  it("shows a form-level server failure in the summary too", async () => {
    const { user, handle } = await renderOnLastPage({
      submitResult: { success: false, analysisError: "GUARDRAIL_ERROR" },
    });
    await satisfyPage(
      handle,
      aiRiskPages[aiRiskPages.length - 1],
      aiRiskConfigs,
    );

    await user.click(screen.getByTestId("wizard-submit"));

    await waitFor(() => expect(summary()).toHaveFocus());
    expect(summary().textContent).toContain("errors.GUARDRAIL_ERROR");
    expect(within(summary()).queryAllByRole("link")).toHaveLength(0);
  });

  it("announces a server rejection once, not again on every page move", async () => {
    // A server rejection is one event. The wizard context value changes
    // identity on every page move, and a refusal effect that depends on it
    // would re-publish — and re-focus the summary — each time the user
    // navigates while the errors are still there.
    const rejectedId = aiRiskPages[0].fieldIds.find(
      (id) => aiRiskConfigs.find((c) => c.id === id)?.required,
    ) as string;
    const { user, handle } = await renderOnLastPage({
      submitResult: {
        success: false,
        errors: { [rejectedId]: ["The server rejected this answer."] },
      },
    });
    await satisfyPage(
      handle,
      aiRiskPages[aiRiskPages.length - 1],
      aiRiskConfigs,
    );
    await user.click(screen.getByTestId("wizard-submit"));
    await waitFor(() => expect(summary()).toHaveFocus());

    await user.click(screen.getByTestId("wizard-previous"));
    const landedOn = aiRiskPages.length - 1;
    await waitFor(() => expect(currentStep()).toBe(landedOn));
    // Let any re-publish triggered by the move settle before looking.
    await act(async () => {});

    // Landing focus belongs to the page heading; the refusal was already
    // announced and the summary must not take focus back. (A landed move
    // retires the refusal, so the summary is not even in the document.)
    expect(
      document.getElementById(`wizard-page-heading-${landedOn}`),
    ).toHaveFocus();
    expect(screen.queryByTestId("wizard-error-summary")).toBeNull();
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
    const handle: FormHandle = { current: null };
    const { Wrapper } = makeWrapper(formId, pages);
    const ui = () => (
      <>
        <FormContent fieldConfigs={configs} submitLabel="Send" pages={pages} />
        <CaptureForm handle={handle} />
      </>
    );
    const view = render(ui(), { wrapper: Wrapper });
    const user = userEvent.setup();

    /** Leave a page the way the user must: answer it, then press Next. */
    const next = async (fromPage: number) => {
      await satisfyPage(handle, pages[fromPage - 1], configs);
      await user.click(screen.getByTestId("wizard-next"));
    };

    return { user, next, rerender: () => view.rerender(ui()) };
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
    const { next } = renderWizard("hcg-self-assessment");

    await next(1);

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
    const { user, next, rerender } = renderWizard("ai-risk-assessment");

    await next(1);
    await waitFor(() => expect(formSteps()).toHaveLength(2));
    rerender();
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
