/**
 * Analysis report schema for AI Risk Assessment form.
 *
 * Defines the structured output format for AI-generated compliance reports.
 * Used by the analysis service to generate typed reports.
 */

import { z } from "zod";

// =============================================================================
// Base Schemas
// =============================================================================

/** Risk levels for various assessments */
export const riskLevelSchema = z.enum(["low", "medium", "high", "critical"]);
export type RiskLevel = z.infer<typeof riskLevelSchema>;

/** Compliance status types */
export const complianceStatusSchema = z.enum([
  "compliant",
  "partial",
  "non-compliant",
  "requires-review",
]);
export type ComplianceStatus = z.infer<typeof complianceStatusSchema>;

/** Compliance score (0-100) */
export const scoreSchema = z.number().min(0).max(100);

// =============================================================================
// Citation Schema
// =============================================================================

/**
 * Citation reference from knowledge base.
 *
 * Uses document indexes from searchKnowledge tool results rather than
 * duplicating source data. The actual source details are correlated
 * post-generation from the tool results.
 */
export const citationSchema = z.object({
  indexes: z
    .array(z.number())
    .describe("Document indexes from searchKnowledge tool results to cite"),
  reasoning: z
    .string()
    .describe("Explanation of how and why these sources apply to the claim"),
});
export type Citation = z.infer<typeof citationSchema>;

/** Array of citations for use in report sections */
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
  priority: z.enum(["low", "medium", "high", "critical"]),
  impact: z
    .string()
    .describe("Expected impact of implementing this recommendation"),
  effort: z.enum(["minimal", "low", "medium", "high", "extensive"]),
  timeframe: z.enum(["immediate", "short-term", "medium-term", "long-term"]),
  category: z.string().describe("Category of the recommendation"),
  citations: citationsSchema
    .optional()
    .describe("Citations from knowledge base supporting this recommendation"),
});
export type Recommendation = z.infer<typeof recommendationSchema>;

// =============================================================================
// Compliance Area Schema
// =============================================================================

export const complianceAreaSchema = z.object({
  area: z.string().describe("Name of the compliance area"),
  score: scoreSchema.describe("Compliance score for this area (0-100)"),
  status: complianceStatusSchema,
  riskLevel: riskLevelSchema,
  summary: z.string().describe("Brief summary of the compliance status"),
  keyFindings: z.array(z.string()).describe("Key findings for this area"),
  recommendations: z
    .array(recommendationSchema)
    .describe("Specific recommendations to improve compliance"),
  regulatoryReferences: z
    .array(z.string())
    .describe(
      "Relevant regulatory references (EU AI Act articles, GDPR articles, etc.)",
    ),
  citations: citationsSchema
    .optional()
    .describe("Citations from knowledge base supporting findings in this area"),
});
export type ComplianceArea = z.infer<typeof complianceAreaSchema>;

// =============================================================================
// Risk Assessment Schema
// =============================================================================

export const riskItemSchema = z.object({
  category: z
    .string()
    .describe("Risk category (e.g., 'Data Privacy', 'Bias', 'Transparency')"),
  description: z.string().describe("Description of the risk"),
  likelihood: z.enum(["very-low", "low", "medium", "high", "very-high"]),
  impact: z.enum(["minimal", "minor", "moderate", "major", "severe"]),
  overallRisk: riskLevelSchema,
  mitigationStrategies: z
    .array(z.string())
    .describe("Strategies to mitigate this risk"),
  timeframe: z
    .enum(["immediate", "short-term", "medium-term", "long-term"])
    .describe("Recommended timeframe for addressing this risk"),
  citations: citationsSchema
    .optional()
    .describe("Citations from knowledge base supporting this risk assessment"),
});

export const riskAssessmentSchema = z.object({
  overallRiskLevel: riskLevelSchema,
  identifiedRisks: z.array(riskItemSchema),
  riskMatrix: z.object({
    high: z.number().describe("Number of high risks"),
    medium: z.number().describe("Number of medium risks"),
    low: z.number().describe("Number of low risks"),
    critical: z.number().describe("Number of critical risks"),
  }),
  riskSummary: z.string().describe("Summary of the overall risk assessment"),
});

// =============================================================================
// Roadmap Schema
// =============================================================================

export const roadmapItemSchema = z.object({
  title: z.string().describe("Title of the implementation item"),
  description: z
    .string()
    .describe("Detailed description of what needs to be done"),
  priority: z.enum(["critical", "high", "medium", "low"]),
  effort: z
    .enum(["minimal", "low", "medium", "high", "extensive"])
    .describe("Estimated effort required"),
  timeframe: z.enum(["immediate", "1-month", "3-months", "6-months", "1-year"]),
  complianceAreas: z
    .array(z.string())
    .describe("Which compliance areas this item addresses"),
  dependencies: z
    .array(z.string())
    .describe("Dependencies or prerequisites for this item"),
});
export type RoadmapItem = z.infer<typeof roadmapItemSchema>;

// =============================================================================
// Regulatory Schemas
// =============================================================================

export const aiActClassificationSchema = z.object({
  riskCategory: z.enum(["minimal", "limited", "high", "unacceptable"]),
  classification: z
    .string()
    .describe("Specific classification under EU AI Act"),
  requirements: z
    .array(z.string())
    .describe("Specific requirements that apply"),
  prohibitions: z.array(z.string()).describe("Any prohibitions that may apply"),
  explanation: z
    .string()
    .describe("Explanation of why this classification applies"),
});

export const industryConsiderationsSchema = z.object({
  sector: z
    .string()
    .describe("Industry sector (e.g., healthcare, finance, education)"),
  specificRegulations: z
    .array(z.string())
    .describe("Industry-specific regulations that apply"),
  bestPractices: z
    .array(z.string())
    .describe("Industry best practices to consider"),
  benchmarks: z.array(z.string()).describe("Industry benchmarks or standards"),
});

// =============================================================================
// Main Analysis Report Schema
// =============================================================================

export const analysisReportSchema = z.object({
  // Executive Summary
  executiveSummary: z.object({
    overallScore: scoreSchema.describe("Overall compliance score (0-100)"),
    complianceLevel: complianceStatusSchema.describe(
      "Overall compliance level",
    ),
    keyStrengths: z
      .array(z.string())
      .describe("Top 3-5 key strengths identified"),
    criticalGaps: z
      .array(z.string())
      .describe("Most critical gaps that need immediate attention"),
    recommendationSummary: z
      .string()
      .describe("High-level summary of key recommendations"),
    citations: citationsSchema
      .optional()
      .describe(
        "Key citations from knowledge base informing the executive summary",
      ),
  }),

  // Detailed compliance analysis by area
  complianceAreas: z
    .array(complianceAreaSchema)
    .describe("Array of compliance area assessments"),

  // Risk assessment
  riskAssessment: riskAssessmentSchema,

  // Regulatory alignment
  regulatoryAlignment: z.object({
    euAiAct: aiActClassificationSchema,
    gdprCompliance: z.object({
      score: scoreSchema,
      status: complianceStatusSchema,
      keyIssues: z.array(z.string()),
      dataProcessingLawfulness: z.enum(["lawful", "questionable", "unlawful"]),
    }),
    nationalRegulations: z
      .array(z.string())
      .describe("Relevant national regulations that may apply"),
  }),

  // Implementation roadmap
  implementationRoadmap: z.object({
    immediate: z
      .array(roadmapItemSchema)
      .describe("Actions needed immediately (0-1 month)"),
    shortTerm: z
      .array(roadmapItemSchema)
      .describe("Short-term actions (1-3 months)"),
    mediumTerm: z
      .array(roadmapItemSchema)
      .describe("Medium-term actions (3-6 months)"),
    longTerm: z
      .array(roadmapItemSchema)
      .describe("Long-term actions (6+ months)"),
  }),

  // Industry considerations
  industryConsiderations: z
    .object(industryConsiderationsSchema.shape)
    .optional(),

  // Additional recommendations
  additionalConsiderations: z.object({
    stakeholderEngagement: z
      .array(z.string())
      .describe("Stakeholder engagement recommendations"),
    monitoring: z
      .array(z.string())
      .describe("Ongoing monitoring recommendations"),
    training: z
      .array(z.string())
      .describe("Training and capacity building recommendations"),
    documentation: z
      .array(z.string())
      .describe("Documentation improvements needed"),
  }),

  // Metadata — filled from the submission by the pipeline, not generated
  metadata: z.object({
    aiSystemName: z.string().describe("Name of the AI system analyzed"),
    organizationName: z.string().describe("Name of the organization"),
  }),
});

/**
 * Version of this form's analysis pipeline. Owned by code, never by the model:
 * it describes how the report was produced, not what the submission said.
 * Bump when the pipeline or report shape changes.
 */
export const AI_RISK_REPORT_VERSION = "2.0";

export type AnalysisReport = z.infer<typeof analysisReportSchema>;
