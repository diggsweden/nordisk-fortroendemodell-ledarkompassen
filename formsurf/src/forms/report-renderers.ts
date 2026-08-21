/**
 * Registry of form-owned report renderers (React component + PDF template),
 * keyed by form ID.
 *
 * Separate from the form registry in `./index.ts` on purpose. Renderers are
 * JSX modules; the form registry is imported by CLI scripts (`pnpm ingest`)
 * and server services that run under node's native type stripping, which
 * strips types but cannot transform JSX. Keeping the two apart lets the whole
 * form graph load in vanilla node.
 *
 * Only render sites — the results page and the PDF routes — import this.
 */

import { aiRiskAssessmentRenderers } from "./ai-risk-assessment/renderers";
import type { FormId } from "./form-ids";
import { hcgSelfAssessmentRenderers } from "./hcg-self-assessment/renderers";
import type { ReportRenderersBase } from "./types";

const rendererRegistry = new Map<string, ReportRenderersBase>([
  ["ai-risk-assessment" satisfies FormId, aiRiskAssessmentRenderers],
  ["hcg-self-assessment" satisfies FormId, hcgSelfAssessmentRenderers],
]);

/**
 * Get the report renderers for a form.
 *
 * @param formId - The unique form identifier
 * @returns The renderers, or undefined for a form with no report renderers
 *   (a form without `analysisConfiguration`, or a stale/unknown form ID)
 */
export function getReportRenderers(
  formId: string,
): ReportRenderersBase | undefined {
  return rendererRegistry.get(formId);
}
