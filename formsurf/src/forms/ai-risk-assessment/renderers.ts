/**
 * Report renderers for the AI Risk Assessment form.
 *
 * Kept out of `form.ts` so the form definition — and therefore the whole form
 * registry — stays free of JSX modules. See `../report-renderers.ts`.
 */

import { defineReportRenderers } from "../types";
import { AIRiskAssessmentReport } from "./report-component";
import { AnalysisReportPDF } from "./report-pdf";
import type { AnalysisReport } from "./report-schema";

export const aiRiskAssessmentRenderers = defineReportRenderers<AnalysisReport>({
  ReportComponent: AIRiskAssessmentReport,
  ReportPDF: AnalysisReportPDF,
  pdfSource: "print-page",
});
