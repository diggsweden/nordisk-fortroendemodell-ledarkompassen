/**
 * Section-level schemas for parallel report generation.
 */
import { z } from "zod";

import {
  aiActClassificationSchema,
  complianceStatusSchema,
  scoreSchema,
} from "./report-schema";

export const regulatoryAlignmentSchema = z.object({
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
});

export const additionalConsiderationsSchema = z.object({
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
});
