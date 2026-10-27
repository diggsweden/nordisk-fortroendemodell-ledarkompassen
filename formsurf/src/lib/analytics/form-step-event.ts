/**
 * Matomo Tag Manager data-layer events for wizard steps.
 *
 * The wizard swaps pages client-side without a URL change, so the container
 * never sees a navigation. Each numbered step instead pushes a `formStep`
 * event carrying a virtual page, which the container's trigger turns into a
 * page view. The container itself is loaded by `MatomoTagManager`.
 */

import type { FormId } from "@/forms/form-ids";

declare global {
  interface Window {
    _mtm?: object[];
  }
}

/**
 * Virtual path segment per form. Each form reports to its own Matomo site,
 * but the segment keeps the reports self-describing.
 */
const VIRTUAL_PATH_SEGMENTS: Record<FormId, string> = {
  "ai-risk-assessment": "ai-risk-assessment",
  "hcg-self-assessment": "human-centric-governance",
};

export type FormStepEvent = {
  event: "formStep";
  eventCategory: string;
  eventAction: string;
  virtualPageUrl: string;
  virtualPageTitle: string;
};

/**
 * @param step - The number the user sees ("Step N of M"), not the wizard page.
 * @param title - The step heading, in the active locale.
 */
export function buildFormStepEvent({
  formId,
  locale,
  step,
  title,
}: {
  formId: FormId;
  locale: string;
  step: number;
  title: string;
}): FormStepEvent {
  return {
    event: "formStep",
    eventCategory: `Step ${step}`,
    eventAction: title,
    virtualPageUrl: `/${locale}/${VIRTUAL_PATH_SEGMENTS[formId]}/step-${step}`,
    virtualPageTitle: `Step ${step}: ${title}`,
  };
}

/**
 * Queue the event on the data layer. Safe before the container loads (and
 * where it never does): the container drains the queue when it starts.
 */
export function pushFormStep(event: FormStepEvent): void {
  window._mtm = window._mtm || [];
  window._mtm.push(event);
}
