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
// Citation Schema
// =============================================================================

export const citationSchema = z.object({
  indexes: z
    .array(z.number())
    .describe("Document indexes from searchKnowledge tool results to cite"),
  reasoning: z
    .string()
    .describe("Explanation of how and why these sources apply to the claim"),
});
export type Citation = z.infer<typeof citationSchema>;

export const citationsSchema = z
  .array(citationSchema)
  .describe("Citations from knowledge base with reasoning for each");

// =============================================================================
// Recommendation Schema
// =============================================================================

export const recommendationSchema = z.object({
  title: z.string().describe("Title of the recommendation"),
  description: z
    .string()
    .describe("Detailed description of the recommendation"),
  priority: prioritySchema,
  citations: citationsSchema
    .optional()
    .describe("Citations supporting this recommendation"),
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
  areaNumber: z.number().min(1).max(8).describe("HCG category number (1-8)"),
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
  citations: citationsSchema
    .optional()
    .describe("Citations from knowledge base supporting this area assessment"),
});
export type AreaAssessment = z.infer<typeof areaAssessmentSchema>;

// =============================================================================
// Risk Category Assessment Schema
// =============================================================================

export const riskCategorySchema = z.object({
  category: z
    .enum(["transparency", "privacy", "discrimination", "reliability"])
    .describe("Risk category"),
  riskLevel: riskLevelSchema,
  impact: z
    .enum(["minor", "moderate", "major", "severe"])
    .describe("Impact level"),
  summary: z.string().describe("Summary of the risk in this category"),
  managementStrategies: z
    .array(z.string())
    .describe("Strategies to manage this risk"),
  citations: citationsSchema
    .optional()
    .describe("Citations supporting this risk assessment"),
});
export type RiskCategory = z.infer<typeof riskCategorySchema>;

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
// Main Analysis Report Schema
// =============================================================================

export const hcgAnalysisReportSchema = z.object({
  assessmentSummary: z.object({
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
    citations: citationsSchema
      .optional()
      .describe("Citations supporting the executive summary"),
  }),

  areaAssessments: z
    .array(areaAssessmentSchema)
    .describe(
      "Detailed assessments for each of the 8 HCG categories, ordered by area number",
    ),

  riskAssessment: z.object({
    overallRiskLevel: riskLevelSchema.describe("Overall risk level"),
    riskCount: z.object({
      high: z.number().describe("Number of high risks"),
      medium: z.number().describe("Number of medium risks"),
      low: z.number().describe("Number of low risks"),
    }),
    riskSummary: z
      .string()
      .describe("Summary paragraph of the overall risk profile"),
    riskCategories: z
      .array(riskCategorySchema)
      .describe(
        "Risk assessment by category: transparency, privacy, discrimination, reliability",
      ),
  }),

  implementationRecommendations: z
    .array(implementationCategorySchema)
    .describe(
      "Implementation recommendations grouped by category: implementation, governance-and-management, regulatory-adaptation",
    ),

  metadata: z.object({
    organizationName: z.string().describe("Name of the organisation assessed"),
    projectName: z
      .string()
      .describe("Name of the initiative or service assessed"),
    analysisVersion: z
      .string()
      .describe("Version of the analysis framework used"),
  }),
});

export type HCGAnalysisReport = z.infer<typeof hcgAnalysisReportSchema>;
