/**
 * Analysis report schema for HCG Self-Assessment form.
 *
 * Defines the structured output format for AI-generated Human Centric Governance
 * analysis reports. Modeled after the analysis template from the Canva infographic.
 */

import { z } from "zod";

// =============================================================================
// Practice and Risk Level Schemas
// =============================================================================

export const practiceLevelSchema = z.enum([
  "early",
  "partial",
  "moderate",
  "advanced",
]);
export type PracticeLevel = z.infer<typeof practiceLevelSchema>;

export const riskLevelSchema = z.enum(["low", "low-medium", "medium", "high"]);
export type RiskLevel = z.infer<typeof riskLevelSchema>;

export const prioritySchema = z.enum(["critical", "high", "medium", "low"]);
export type Priority = z.infer<typeof prioritySchema>;

export const scoreSchema = z.number().min(0).max(100);

// =============================================================================
// Recommendation Schema
// =============================================================================

export const recommendationSchema = z.object({
  title: z.string().describe("Title of the recommendation"),
  description: z
    .string()
    .describe("Detailed description of the recommendation"),
  priority: prioritySchema,
});
export type Recommendation = z.infer<typeof recommendationSchema>;

// =============================================================================
// Per-Area Assessment Schema (8 HCG categories)
// =============================================================================

export const areaAssessmentSchema = z.object({
  areaName: z
    .string()
    .describe(
      "Name of the HCG area (e.g., 'Put human needs and everyday life at the centre')",
    ),
  areaNumber: z.number().min(1).max(8).describe("HCG principle number (1-8)"),
  practiceLevel: practiceLevelSchema.describe(
    "Level of human-centric practice in this area",
  ),
  riskLevel: riskLevelSchema.describe("Risk level for this area"),
  score: scoreSchema.describe("Percentage score for this area (0-100)"),
  summary: z
    .string()
    .describe("Brief narrative summary of the assessment for this area"),
  keyObservations: z
    .array(z.string())
    .describe("Key observations for this area (3-5 bullet points)"),
  recommendations: z
    .array(recommendationSchema)
    .describe("Top recommendations for this area, ordered by priority"),
});
export type AreaAssessment = z.infer<typeof areaAssessmentSchema>;

// =============================================================================
// Implementation Recommendation Schema
// =============================================================================

export const implementationCategorySchema = z.object({
  category: z
    .enum([
      "implementation",
      "governance-and-management",
      "regulatory-adaptation",
    ])
    .describe("Implementation category"),
  actions: z
    .array(
      z.object({
        title: z.string().describe("Title of the action"),
        description: z
          .string()
          .describe("Description of what needs to be done"),
        priority: prioritySchema,
        relatedAreas: z
          .array(z.string())
          .describe("Which HCG areas this action addresses"),
      }),
    )
    .describe("Actions within this category"),
});
export type ImplementationCategory = z.infer<
  typeof implementationCategorySchema
>;

// =============================================================================
// Report Sub-Schemas
// =============================================================================

// Named separately so the per-area pipeline's synthesis pass can generate the
// non-area part of the report on its own; composed unchanged below.
export const assessmentSummarySchema = z.object({
  overallLevel: practiceLevelSchema.describe(
    "Overall level of Human Centric practice",
  ),
  overallScore: scoreSchema.describe("Overall percentage score (0-100)"),
  overallRecommendation: z
    .string()
    .describe(
      "High-level overall recommendation for improving human-centric governance",
    ),
  keyStrengths: z
    .array(z.string())
    .describe("Top 3-5 key strengths identified across all areas"),
  keyGaps: z
    .array(z.string())
    .describe("Top 3-5 key uncertainties to reflect on"),
});

/**
 * Version of this form's analysis pipeline. Owned by code, never by the model:
 * it describes how the report was produced, not what the submission said.
 * Bump when the pipeline or report shape changes.
 */
export const HCG_REPORT_VERSION = "1.0";

export const reportMetadataSchema = z.object({
  projectName: z
    .string()
    .describe(
      "Short name for the initiative or service assessed, derived from the submission. A title, not a sentence — no trailing punctuation.",
    ),
});

// =============================================================================
// Main Analysis Report Schema
// =============================================================================

export const hcgAnalysisReportSchema = z.object({
  assessmentSummary: assessmentSummarySchema,

  areaAssessments: z
    .array(areaAssessmentSchema)
    .describe(
      "Detailed assessments for each of the 8 HCG principles, ordered by area number",
    ),

  implementationRecommendations: z
    .array(implementationCategorySchema)
    .describe(
      "Implementation recommendations grouped by category: implementation, governance-and-management, regulatory-adaptation",
    ),

  metadata: reportMetadataSchema,
});

export type HCGAnalysisReport = z.infer<typeof hcgAnalysisReportSchema>;
