import { act, renderHook } from "@testing-library/react";
import { type ReactNode, useMemo } from "react";
import {
  FormProvider,
  type Resolver,
  type UseFormReturn,
  useForm,
} from "react-hook-form";
import { describe, expect, it } from "vitest";

import type { WizardPage } from "@/lib/form-wizard";
import {
  useBlockedNavigation,
  useOptionalWizard,
  useWizard,
  WizardProvider,
} from "./use-wizard";

const pages: WizardPage[] = [
  {
    page: 1,
    title: "Context",
    numberedIndex: null,
    numberedTotal: 2,
    sections: [
      { key: "s.ctx", title: "Context", numbered: false, fieldIds: ["name"] },
    ],
    fieldIds: ["name"],
  },
  {
    page: 2,
    title: "P1",
    numberedIndex: 1,
    numberedTotal: 2,
    sections: [{ key: "s.p1", title: "P1", numbered: true, fieldIds: ["q1"] }],
    fieldIds: ["q1"],
  },
  {
    page: 3,
    title: "P2",
    numberedIndex: 2,
    numberedTotal: 2,
    sections: [{ key: "s.p2", title: "P2", numbered: true, fieldIds: ["q2"] }],
    fieldIds: ["q2"],
  },
];

type WrapperFormValues = { name: string; q1: string; q2: string };

// RHF wrapper whose resolver fails while `name` is empty — exercises the
// forward-navigation validation gate without Zod.
const failingResolver: Resolver<WrapperFormValues> = async (values) => {
  if (!values.name) {
    return {
      values: {},
      errors: { name: { type: "required", message: "Required" } },
    };
  }
  return { values, errors: {} as Record<string, never> };
};

const passingResolver: Resolver<WrapperFormValues> = async (values) => ({
  values,
  errors: {} as Record<string, never>,
});

// Fails ONLY while `q1` (page 2) is empty — used to prove that the gate
// checks the page being LEFT, wherever the user is heading.
const q1FailingResolver: Resolver<WrapperFormValues> = async (values) => {
  if (!values.q1) {
    return {
      values: {},
      errors: { q1: { type: "required", message: "Required" } },
    };
  }
  return { values, errors: {} as Record<string, never> };
};

function Wrapper({ children }: { children: ReactNode }) {
  const form = useForm<WrapperFormValues>({
    defaultValues: { name: "", q1: "", q2: "" },
    resolver: failingResolver,
  });
  return (
    <FormProvider {...form}>
      <WizardProvider pages={pages}>{children}</WizardProvider>
    </FormProvider>
  );
}

function ValidWrapper({ children }: { children: ReactNode }) {
  const form = useForm<WrapperFormValues>({
    defaultValues: { name: "filled", q1: "", q2: "" },
    resolver: passingResolver,
  });
  return (
    <FormProvider {...form}>
      <WizardProvider pages={pages}>{children}</WizardProvider>
    </FormProvider>
  );
}

// Page 1 (`name`) is valid, page 2 (`q1`) is not.
function Q1InvalidWrapper({ children }: { children: ReactNode }) {
  const form = useForm<WrapperFormValues>({
    defaultValues: { name: "filled", q1: "", q2: "" },
    resolver: q1FailingResolver,
  });
  return (
    <FormProvider {...form}>
      <WizardProvider pages={pages}>{children}</WizardProvider>
    </FormProvider>
  );
}

type TriggerArgs = Parameters<UseFormReturn<WrapperFormValues>["trigger"]>;

/**
 * Wrapper factory that records every trigger() call the provider makes —
 * pins the contract: which field ids are validated and with what focus
 * behavior. The wrap happens before FormProvider so the provider sees the
 * recording trigger.
 */
function createTriggerSpyWrapper() {
  const triggerCalls: TriggerArgs[] = [];
  function SpyWrapper({ children }: { children: ReactNode }) {
    const form = useForm<WrapperFormValues>({
      defaultValues: { name: "filled", q1: "", q2: "" },
      resolver: passingResolver,
    });
    const spiedForm = useMemo(() => {
      const originalTrigger = form.trigger;
      const recordingTrigger: typeof originalTrigger = (...args) => {
        triggerCalls.push(args);
        return originalTrigger(...args);
      };
      return { ...form, trigger: recordingTrigger };
    }, [form]);
    return (
      <FormProvider {...spiedForm}>
        <WizardProvider pages={pages}>{children}</WizardProvider>
      </FormProvider>
    );
  }
  return { SpyWrapper, triggerCalls };
}

describe("useWizard", () => {
  it("starts on page 1", () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });
    expect(result.current.currentPage).toBe(1);
    expect(result.current.pages).toHaveLength(3);
  });

  it("blocks next() while the current page is invalid", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });

    let nav: Awaited<ReturnType<typeof result.current.next>> | undefined;
    await act(async () => {
      nav = await result.current.next();
    });

    expect(nav).toMatchObject({ ok: false });
    expect(result.current.currentPage).toBe(1);
  });

  it("blocks forward goToPage while the current page is invalid, allows backward", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });

    let nav: Awaited<ReturnType<typeof result.current.goToPage>> | undefined;
    await act(async () => {
      nav = await result.current.goToPage(2);
    });
    expect(nav).toMatchObject({ ok: false });
    expect(result.current.currentPage).toBe(1);

    await act(async () => {
      nav = await result.current.goToPage(1);
    });
    expect(nav).toEqual({ ok: true, page: 1 });
  });

  it("rejects out-of-range and non-integer pages", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });

    let nav: Awaited<ReturnType<typeof result.current.goToPage>> | undefined;
    for (const target of [0, 99, 1.5]) {
      await act(async () => {
        nav = await result.current.goToPage(target);
      });
      expect(nav).toMatchObject({ ok: false });
    }
    expect(result.current.currentPage).toBe(1);
  });

  it("maps fields to pages", () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });
    expect(result.current.pageForField("q2")?.page).toBe(3);
    expect(result.current.pageForField("nope")).toBeUndefined();
  });

  it("next() and previous() move between pages when valid", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: ValidWrapper });

    await act(async () => {
      await result.current.next();
    });
    expect(result.current.currentPage).toBe(2);

    await act(async () => {
      await result.current.previous();
    });
    expect(result.current.currentPage).toBe(1);
  });

  it("refuses a forward jump past the highest page reached, even off a valid page", async () => {
    // A page is opened by advancing onto it. 1 -> 3 would skip page 2
    // without ever validating it, so it is refused before any validation
    // runs — and refused silently: there is nothing on page 1 to fix.
    const { result } = renderHook(
      () => ({ wizard: useWizard(), blocked: useBlockedNavigation() }),
      { wrapper: ValidWrapper },
    );

    let nav:
      | Awaited<ReturnType<typeof result.current.wizard.goToPage>>
      | undefined;
    await act(async () => {
      nav = await result.current.wizard.goToPage(3);
    });
    expect(nav).toMatchObject({ ok: false });
    expect((nav as { error: string }).error).toMatch(/not been reached/);
    expect(result.current.wizard.currentPage).toBe(1);
    expect(result.current.blocked).toBeNull();
  });

  it("tracks the highest page reached and lets the user revisit it", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: ValidWrapper });
    expect(result.current.maxReached).toBe(1);

    await act(async () => {
      await result.current.next();
    });
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.maxReached).toBe(3);

    await act(async () => {
      await result.current.goToPage(1);
    });
    expect(result.current.currentPage).toBe(1);
    // maxReached does not shrink on the way back
    expect(result.current.maxReached).toBe(3);

    // Page 3 was reached, so jumping back to it is a revisit, not a skip.
    let nav: Awaited<ReturnType<typeof result.current.goToPage>> | undefined;
    await act(async () => {
      nav = await result.current.goToPage(3);
    });
    expect(nav).toEqual({ ok: true, page: 3 });
  });

  it("previous() on page 1 errors without moving", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: ValidWrapper });
    let nav: Awaited<ReturnType<typeof result.current.previous>> | undefined;
    await act(async () => {
      nav = await result.current.previous();
    });
    expect(nav).toMatchObject({ ok: false });
    expect(result.current.currentPage).toBe(1);
  });

  it("gates a revisit forward on the page being left", async () => {
    // Reach page 3 while everything passes, go back to 2, and find it
    // invalid: returning to 3 is within reach, but the gate still applies
    // to the page being left — otherwise a revisit would smuggle a broken
    // page past the invariant.
    const { result } = renderHook(() => useWizard(), {
      wrapper: Q1InvalidWrapper,
    });
    // Page 1 is valid; page 2 (q1) is not, but nothing checks page 2 until
    // it is being left.
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.currentPage).toBe(2);

    let nav: Awaited<ReturnType<typeof result.current.goToPage>> | undefined;
    await act(async () => {
      nav = await result.current.next();
    });
    expect(nav).toMatchObject({ ok: false });
    expect(result.current.currentPage).toBe(2);
    expect(result.current.maxReached).toBe(2);
  });

  it("next() triggers only the current page's fields, never focusing one", async () => {
    // shouldFocus stays false whatever the caller asks for: RHF would put
    // focus on the first invalid field, and the error summary — which says
    // WHICH step was refused and how many answers are missing — is what takes
    // focus on a refusal instead.
    const { SpyWrapper, triggerCalls } = createTriggerSpyWrapper();
    const { result } = renderHook(() => useWizard(), { wrapper: SpyWrapper });

    await act(async () => {
      await result.current.next();
    });

    expect(triggerCalls).toHaveLength(1);
    expect(triggerCalls[0][0]).toEqual(["name"]);
    expect(triggerCalls[0][1]).toEqual({ shouldFocus: false });
  });

  it("same-tick tool batches see intermediate navigation (synchronous page ref)", async () => {
    // Two navigations in one assistant turn run before React commits
    // setCurrentPage. A state-closure implementation makes the second call
    // compute from the pre-navigation page (goToPage(2) then next() would
    // land on 2, not 3).
    const { result } = renderHook(() => useWizard(), { wrapper: ValidWrapper });

    let first: Awaited<ReturnType<typeof result.current.goToPage>> | undefined;
    let second: Awaited<ReturnType<typeof result.current.next>> | undefined;
    await act(async () => {
      // Same tick: no rerender between the two awaited calls
      first = await result.current.goToPage(2);
      second = await result.current.next();
    });

    expect(first).toEqual({ ok: true, page: 2 });
    expect(second).toEqual({ ok: true, page: 3 });
    expect(result.current.getCurrentPage()).toBe(3);
    expect(result.current.currentPage).toBe(3);
  });

  it("getCurrentPage() matches currentPage after a normal navigation", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: ValidWrapper });

    await act(async () => {
      await result.current.next();
    });

    expect(result.current.currentPage).toBe(2);
    expect(result.current.getCurrentPage()).toBe(2);
  });

  it("goToPage with focusOnError: false triggers with shouldFocus: false", async () => {
    const { SpyWrapper, triggerCalls } = createTriggerSpyWrapper();
    const { result } = renderHook(() => useWizard(), { wrapper: SpyWrapper });

    await act(async () => {
      await result.current.goToPage(2, { focusOnError: false });
    });

    expect(triggerCalls).toHaveLength(1);
    expect(triggerCalls[0][0]).toEqual(["name"]);
    expect(triggerCalls[0][1]).toEqual({ shouldFocus: false });
  });
  it("reports the landing-scroll intent of the last navigation", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: ValidWrapper });

    // Default: prev/next navigation scrolls the new page's heading to the top.
    await act(async () => {
      await result.current.next();
    });
    expect(result.current.shouldScrollOnLand()).toBe(true);

    // Step-indicator clicks opt out — the user is looking at the stepper and
    // the page must not move under them.
    await act(async () => {
      await result.current.goToPage(3, { scroll: false });
    });
    expect(result.current.shouldScrollOnLand()).toBe(false);

    // The intent is per-navigation, not sticky.
    await act(async () => {
      await result.current.previous();
    });
    expect(result.current.shouldScrollOnLand()).toBe(true);
  });

  it("keeps the previous scroll intent when navigation is rejected", async () => {
    const { result } = renderHook(() => useWizard(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.goToPage(2, { scroll: false });
    });
    expect(result.current.currentPage).toBe(1);
    // Blocked by validation — nothing landed, so nothing was recorded.
    expect(result.current.shouldScrollOnLand()).toBe(true);
  });
});

describe("useOptionalWizard", () => {
  it("returns null outside a WizardProvider", () => {
    const { result } = renderHook(() => useOptionalWizard());
    expect(result.current).toBeNull();
  });

  it("returns null when WizardProvider received null pages", () => {
    function NullWrapper({ children }: { children: ReactNode }) {
      const form = useForm({ defaultValues: {} });
      return (
        <FormProvider {...form}>
          <WizardProvider pages={null}>{children}</WizardProvider>
        </FormProvider>
      );
    }
    const { result } = renderHook(() => useOptionalWizard(), {
      wrapper: NullWrapper,
    });
    expect(result.current).toBeNull();
  });
});

describe("useBlockedNavigation", () => {
  /** The wizard plus the refusal it published, from one render. */
  function useWizardAndBlock() {
    return { wizard: useWizard(), blocked: useBlockedNavigation() };
  }

  it("publishes the refused target, the page that failed and its bad fields", async () => {
    const { result } = renderHook(useWizardAndBlock, { wrapper: Wrapper });

    expect(result.current.blocked).toBeNull();

    await act(async () => {
      await result.current.wizard.goToPage(2);
    });

    expect(result.current.blocked).toEqual({
      kind: "navigation",
      targetPage: 2,
      sourcePage: 1,
      fieldIds: ["name"],
      attempt: 1,
    });
  });

  it("publishes a NEW refusal on every attempt", async () => {
    // The load-bearing case: nothing about the second attempt differs —
    // same target, same empty field, same message. Only a fresh object with a
    // higher `attempt` distinguishes it, which is what lets the summary pull
    // focus again where a live region would have stayed silent.
    const { result } = renderHook(useWizardAndBlock, { wrapper: Wrapper });

    await act(async () => {
      await result.current.wizard.next();
    });
    const first = result.current.blocked;

    await act(async () => {
      await result.current.wizard.next();
    });
    const second = result.current.blocked;

    expect(first?.attempt).toBe(1);
    expect(second?.attempt).toBe(2);
    expect(second).not.toBe(first);
  });

  it("stays quiet for tool navigation (focusOnError: false)", async () => {
    const { result } = renderHook(useWizardAndBlock, { wrapper: Wrapper });

    await act(async () => {
      await result.current.wizard.goToPage(2, { focusOnError: false });
    });

    expect(result.current.wizard.currentPage).toBe(1);
    expect(result.current.blocked).toBeNull();
  });

  it("clears once a navigation lands", async () => {
    // Page 1 valid, page 2 not: reach page 2, get refused going forward,
    // then land back on page 1.
    const { result } = renderHook(useWizardAndBlock, {
      wrapper: Q1InvalidWrapper,
    });
    await act(async () => {
      await result.current.wizard.next();
    });
    expect(result.current.wizard.currentPage).toBe(2);

    await act(async () => {
      await result.current.wizard.next();
    });
    expect(result.current.blocked).not.toBeNull();

    // A refused move leaves it standing…
    await act(async () => {
      await result.current.wizard.goToPage(3, { focusOnError: false });
    });
    expect(result.current.blocked).not.toBeNull();
    // …and a move that lands somewhere else retires it. Backward moves are
    // never gated.
    await act(async () => {
      await result.current.wizard.goToPage(1);
    });

    expect(result.current.blocked).toBeNull();
  });

  it("keeps the refusal when the target is the page already shown", async () => {
    const { result } = renderHook(useWizardAndBlock, { wrapper: Wrapper });

    await act(async () => {
      await result.current.wizard.next();
    });
    const refusal = result.current.blocked;
    expect(refusal).not.toBeNull();

    // Clicking the current step is a move to where the user already is:
    // nothing changes, so the "what is still missing" list must not vanish.
    let nav:
      | Awaited<ReturnType<typeof result.current.wizard.goToPage>>
      | undefined;
    await act(async () => {
      nav = await result.current.wizard.goToPage(1);
    });

    expect(nav).toEqual({ ok: true, page: 1 });
    expect(result.current.blocked).toBe(refusal);
  });

  it("publishes a rejected submit with fields from any page", async () => {
    const { result } = renderHook(useWizardAndBlock, { wrapper: ValidWrapper });

    act(() => {
      result.current.wizard.publishSubmitRefusal(["name", "q2"], "Rejected");
    });

    expect(result.current.blocked).toEqual({
      kind: "submit",
      fieldIds: ["name", "q2"],
      formError: "Rejected",
      attempt: 1,
    });

    // Same rule as the gate: a second identical submit is a new object.
    act(() => {
      result.current.wizard.publishSubmitRefusal(["name", "q2"], "Rejected");
    });
    expect(result.current.blocked?.attempt).toBe(2);
  });

  it("focusField opens the field's page and keeps the refusal that listed it", async () => {
    const { result } = renderHook(useWizardAndBlock, { wrapper: ValidWrapper });
    await act(async () => {
      await result.current.wizard.next();
      await result.current.wizard.next();
    });
    expect(result.current.wizard.currentPage).toBe(3);

    act(() => {
      result.current.wizard.publishSubmitRefusal(["name"]);
    });
    const refusal = result.current.blocked;

    // `name` lives on page 1: a backward move, then focus once it renders.
    let nav:
      | Awaited<ReturnType<typeof result.current.wizard.focusField>>
      | undefined;
    await act(async () => {
      nav = await result.current.wizard.focusField("name");
    });
    expect(nav).toEqual({ ok: true, page: 1 });
    expect(result.current.wizard.currentPage).toBe(1);
    // Landing normally retires a refusal; working through its list must not.
    expect(result.current.blocked).toBe(refusal);
  });

  it("is null outside a wizard", () => {
    const { result } = renderHook(() => useBlockedNavigation());
    expect(result.current).toBeNull();
  });
});
