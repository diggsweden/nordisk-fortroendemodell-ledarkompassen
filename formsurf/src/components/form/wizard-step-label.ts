import type { WizardPage } from "@/lib/form-wizard";

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/**
 * The name a step goes by in the UI — what the stepper prints under its badge
 * ("Step 3", or "About" for the unnumbered intro page).
 *
 * Shared with the error summary on purpose: the summary names the step that
 * could not be opened, and a user hunting for it on the stepper has to find
 * the same words there.
 */
export function getStepLabel(
  page: WizardPage,
  tWizard: Translate,
  tForms: Translate,
): string {
  return page.numberedIndex === null
    ? tWizard("aboutStep")
    : tForms("numbering.step", { index: page.numberedIndex });
}
