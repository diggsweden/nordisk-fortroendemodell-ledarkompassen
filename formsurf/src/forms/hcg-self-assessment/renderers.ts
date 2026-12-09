/**
 * Report renderers for the HCG Self-Assessment form.
 *
 * Kept out of `form.ts` so the form definition — and therefore the whole form
 * registry — stays free of JSX modules. See `../report-renderers.ts`.
 */

import { defineReportRenderers } from "../types";
import { HCGSelfAssessmentReport } from "./report-component";
import { AnalysisReportPDF } from "./report-pdf";
import type { HCGAnalysisReport } from "./report-schema";

export const hcgSelfAssessmentRenderers =
  defineReportRenderers<HCGAnalysisReport>({
    ReportComponent: HCGSelfAssessmentReport,
    ReportPDF: AnalysisReportPDF,
    pdfSource: "print-page",
  });
