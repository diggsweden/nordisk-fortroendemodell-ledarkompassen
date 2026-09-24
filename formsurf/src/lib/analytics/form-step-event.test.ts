import { afterEach, describe, expect, it } from "vitest";
import { buildFormStepEvent, pushFormStep } from "./form-step-event";

describe("buildFormStepEvent", () => {
  it("builds the payload the Matomo container expects", () => {
    // The example from HCG-48, verbatim.
    expect(
      buildFormStepEvent({
        formId: "hcg-self-assessment",
        locale: "sv",
        step: 3,
        title: "Ge människor en sömlös upplevelse",
      }),
    ).toEqual({
      event: "formStep",
      eventCategory: "Step 3",
      eventAction: "Ge människor en sömlös upplevelse",
      virtualPageUrl: "/sv/human-centric-governance/step-3",
      virtualPageTitle: "Step 3: Ge människor en sömlös upplevelse",
    });
  });

  it("gives each form its own virtual path", () => {
    const event = buildFormStepEvent({
      formId: "ai-risk-assessment",
      locale: "sv",
      step: 1,
      title: "Allmän information",
    });

    expect(event.virtualPageUrl).toBe("/sv/ai-risk-assessment/step-1");
  });

  it("prefixes the default locale too", () => {
    const event = buildFormStepEvent({
      formId: "hcg-self-assessment",
      locale: "en",
      step: 1,
      title: "Put human needs and everyday life at the centre",
    });

    expect(event.virtualPageUrl).toBe("/en/human-centric-governance/step-1");
  });
});

describe("pushFormStep", () => {
  afterEach(() => {
    delete window._mtm;
  });

  const event = buildFormStepEvent({
    formId: "hcg-self-assessment",
    locale: "en",
    step: 1,
    title: "Title",
  });

  it("creates the data layer when the container has not loaded", () => {
    pushFormStep(event);

    expect(window._mtm).toEqual([event]);
  });

  it("appends to an existing data layer", () => {
    const start = { event: "mtm.Start" };
    window._mtm = [start];

    pushFormStep(event);

    expect(window._mtm).toEqual([start, event]);
  });
});
