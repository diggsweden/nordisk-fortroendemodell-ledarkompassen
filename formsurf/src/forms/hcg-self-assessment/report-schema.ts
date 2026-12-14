/**
 * Analysis report schema for HCG Self-Assessment form.
 *
 * Defines the structured output format for AI-generated Human Centric Governance
 * analysis reports. Modeled after the analysis template from the Canva infographic.
 *
 * The `describe()` strings are instructions the model weighs at least as much
 * as the system prompt, so they follow the register in analysis-register.ts:
 * the report reflects on what was answered, it never grades or instructs.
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

export const scoreSchema = z.number().min(0).max(100);

/** Question ids from the submission that a statement rests on. */
const basedOnSchema = z.array(z.string());

// =============================================================================
// Discussion Point Schema
// =============================================================================

/**
 * A point for the organisation to discuss.
 *
 * Kept under the JSON key `recommendations` so reports stored before this
 * change still render within their TTL; the descriptions and the register
 * define what the field holds. Rename the key at the next breaking change to
 * the report shape.
 */
export const recommendationSchema = z.object({
  title: z
    .string()
    .describe(
      "The point to discuss, phrased as a question to the organisation (e.g. 'Who in your organisation owns the whole user journey?'). Never an instruction.",
    ),
  // "And what remains open" stays, though a summary no longer has to say
  // it: with the open part optional here too, 18 reports held 122 and 152
  // misreported answers where they had held 97.
  description: z
    .string()
    .describe(
      "Two or three sentences on why the answers raise this question and what remains open. Second person plural, reflective; every statement about the organisation opens from the answers with the register's openers, never as a flat fact. No instructions, no walking through the answers one by one, no question ids in the text.",
    ),
  basedOn: basedOnSchema
    .min(1)
    .describe(
      "Ids of the questions this point rests on, answered or left blank (e.g. 'q2-end-to-end-ownership', 'project-description'). At least one.",
    ),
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
    "Estimated level of human-centric practice this principle's answers point to. An estimate from self-rated answers, not a measurement.",
  ),
  riskLevel: riskLevelSchema.describe(
    "Estimated risk level for this principle, following from the answers",
  ),
  score: scoreSchema.describe(
    "Estimated position (0-100) the answers place this principle at. An estimate, not a measurement; never comment on it in the prose.",
  ),
  summary: z
    .string()
    .describe(
      "Two to four sentences on what the answers for this principle, taken together, suggest. It may also say what they leave open, and need not. Every statement about the organisation opens from the answers (the register's opener for one answer, or for a reading across them) and never states flatly how things are. Interprets; does not walk through the answers one by one, which the observations already do.",
    ),
  keyObservations: z
    .array(z.string())
    .describe(
      "Written by code, never by the model: the evidence sentence of every option question of this principle — what was chosen, quoted with the question, or that it was left blank.",
    ),
  answered: z
    .boolean()
    .optional()
    .describe(
      "Written by code, never by the model: whether any question of this principle has a chosen answer. False means the renderers show no level, risk or score — there is nothing to estimate from. Absent in reports stored before 1.3.",
    ),
  notRelevant: z
    .boolean()
    .optional()
    .describe(
      "Written by code, never by the model: every question of this principle was answered 'not relevant'. The principle was not sent to the model; the renderers say it does not apply instead of showing a summary, level or score. Absent in reports stored before it existed.",
    ),
  recommendations: z
    .array(recommendationSchema)
    .describe(
      "2-4 points to discuss for this principle, phrased as questions, ordered by how much weight the answers give them",
    ),
  basedOn: basedOnSchema.describe(
    "Ids of the questions in this principle (and any context question) the respondents gave an answer to — including 'don't know' or 'not relevant' — and that the assessment rests on. Never a question left blank. Empty when every question was left blank.",
  ),
});
export type AreaAssessment = z.infer<typeof areaAssessmentSchema>;

// =============================================================================
// Collected Discussion Points Schema
// =============================================================================

export const implementationCategorySchema = z.object({
  category: z
    .enum([
      "implementation",
      "governance-and-management",
      "regulatory-adaptation",
    ])
    .describe("Category the discussion points belong to"),
  actions: z
    .array(
      z.object({
        title: z
          .string()
          .describe(
            "The point to discuss, phrased as a question to the organisation. Never an instruction.",
          ),
        description: z
          .string()
          .describe(
            "Two or three sentences on why the answers raise this question. Second person plural, no instructions.",
          ),
        relatedAreas: z
          .array(z.string())
          .describe("Which HCG areas this point relates to"),
        basedOn: basedOnSchema
          .min(1)
          .describe("Ids of the questions this point rests on. At least one."),
      }),
    )
    .describe("Discussion points within this category"),
});
export type ImplementationCategory = z.infer<
  typeof implementationCategorySchema
>;

/**
 * The model sometimes emits the same category twice; the renderers key on the
 * category, so a duplicate shows as two headings (and two React keys). Merge
 * repeats into one entry, in order of first appearance.
 */
export function mergeImplementationCategories(
  categories: readonly ImplementationCategory[],
): ImplementationCategory[] {
  const merged = new Map<
    ImplementationCategory["category"],
    ImplementationCategory
  >();
  for (const entry of categories) {
    const existing = merged.get(entry.category);
    merged.set(
      entry.category,
      existing
        ? { ...existing, actions: [...existing.actions, ...entry.actions] }
        : { ...entry, actions: [...entry.actions] },
    );
  }
  return [...merged.values()];
}

// =============================================================================
// Report Sub-Schemas
// =============================================================================

// Named separately so the per-area pipeline's synthesis pass can generate the
// non-area part of the report on its own; composed unchanged below.
export const assessmentSummarySchema = z.object({
  overallLevel: practiceLevelSchema.describe(
    "Estimated overall level of human-centric practice, following from the per-principle estimates",
  ),
  overallScore: scoreSchema.describe(
    "Estimated overall position (0-100), following from the per-principle scores",
  ),
  overallRecommendation: z
    .string()
    .describe(
      "Closing paragraph (3-5 sentences): what the answers, taken together, suggest is worth discussing first. Second person plural, reflective, no instructions, no grades.",
    ),
  keyStrengths: z
    .array(z.string())
    .describe(
      "3-5 things the answers suggest are working, each opening from the answers with the register's openers",
    ),
  keyGaps: z
    .array(z.string())
    .describe(
      "Up to five open questions the answers leave: what they do not show, or which questions were left blank. Fewer, or none, when the answers leave fewer. Uncertainties, not deficits.",
    ),
});
export type AssessmentSummary = z.infer<typeof assessmentSummarySchema>;

// =============================================================================
// Model-facing drafts
// =============================================================================

/**
 * What the model is asked for, as opposed to what the report stores.
 * Observations are written by code from the answers
 * (analysis-observations.ts), so the model's area draft has none. The
 * summary's strengths and open questions carry the ids of the questions they
 * rest on while the review runs, and are stored as plain strings afterwards
 * (`finalizeSummary`), so the stored report shape does not change.
 */
export const areaDraftSchema = areaAssessmentSchema.omit({
  keyObservations: true,
  answered: true,
  notRelevant: true,
});
export type AreaDraft = z.infer<typeof areaDraftSchema>;

const groundedStrengthSchema = z.object({
  text: z
    .string()
    .describe(
      "One thing the answers suggest is working, opening from the answers: the register's opener for one answer where it rests on one [yes] or [high] answer, its opener for a reading across several where it reads across several. Never a flat fact about the organisation.",
    ),
  basedOn: basedOnSchema
    .min(1)
    .describe(
      "Ids of the questions this rests on: questions with a chosen answer, never blank ones. At least one.",
    ),
});

const groundedGapSchema = z.object({
  text: z
    .string()
    .describe(
      "One open question the answers leave, as an open question and never as a deficit. A blank or skipped question takes the register's not-shown opener; a 'no' or neutral answer is reported as what was answered and then what it leaves open — never as something the answers do not show. A gap is always about a question the form asked or left blank; a dimension no question covers — how something is done, by whom, how it is followed up — is not the organisation's gap and is not written, or is put to them as a question.",
    ),
  basedOn: basedOnSchema
    .min(1)
    .describe(
      "Ids of the questions this rests on, blank, skipped or answered. At least one.",
    ),
});

export const assessmentSummaryDraftSchema = assessmentSummarySchema.extend({
  keyStrengths: z
    .array(groundedStrengthSchema)
    .describe("3-5 things the answers suggest are working"),
  keyGaps: z
    .array(groundedGapSchema)
    .describe(
      "Up to five open questions the answers leave; fewer, or none, when the answers leave fewer. Uncertainties, not deficits.",
    ),
});
export type AssessmentSummaryDraft = z.infer<
  typeof assessmentSummaryDraftSchema
>;

/** The stored summary: the drafted items reduced to their text. */
export function finalizeSummary(
  draft: AssessmentSummaryDraft,
): AssessmentSummary {
  return {
    ...draft,
    keyStrengths: draft.keyStrengths.map((item) => item.text),
    keyGaps: draft.keyGaps.map((item) => item.text),
  };
}

/**
 * The bands the model is given for the per-principle estimates, so the
 * overall level code derives from a recomputed score means the same thing.
 */
const LEVEL_BANDS: ReadonlyArray<readonly [max: number, level: PracticeLevel]> =
  [
    [25, "early"],
    [50, "partial"],
    [75, "moderate"],
    [100, "advanced"],
  ];

const levelForScore = (score: number): PracticeLevel =>
  LEVEL_BANDS.find(([max]) => score <= max)?.[1] ?? "advanced";

/**
 * The total taken from the principles the respondents actually answered.
 *
 * A principle nobody answered is scored low by the model (it is told to), and
 * averaging those into the total makes the headline figure a claim about
 * questions no one answered — the opposite of what the report says two lines
 * below it. Code recomputes the total and the level over the answered
 * principles only, so the coverage line under the score is true. With nothing
 * answered there is nothing to recompute; the renderers show no total at all.
 * Reports stored before the coverage flag existed have no `answered` and are
 * treated as fully answered, which is what they were.
 */
export function overallFromAnswered(
  report: HCGAnalysisReport,
): HCGAnalysisReport {
  const answered = report.areaAssessments.filter(
    (area) => area.answered !== false,
  );
  if (
    answered.length === 0 ||
    answered.length === report.areaAssessments.length
  )
    return report;
  const score = Math.round(
    answered.reduce((sum, area) => sum + area.score, 0) / answered.length,
  );
  return {
    ...report,
    assessmentSummary: {
      ...report.assessmentSummary,
      overallScore: score,
      overallLevel: levelForScore(score),
    },
  };
}

/**
 * Version of this form's analysis pipeline. Owned by code, never by the model:
 * it describes how the report was produced, not what the submission said.
 * Bump when the pipeline or report shape changes.
 *
 * 1.1 (2026-09): register rewrite — discussion points instead of prioritised
 * recommendations, `basedOn` question ids, submission shown with option labels.
 * 1.2 (2026-09): observations written by code from the answers; summary items
 * checked against the states of the answers they cite.
 * 1.3 (2026-09): `answered` per principle, so a principle nobody answered is
 * shown as having no basis rather than as a level, a risk and a score.
 * 1.3 (2026-09-15, shape unchanged): the review gate (analysis-review.ts)
 * replaces the lexical grounding check; the model no longer restates answers.
 */
export const HCG_REPORT_VERSION = "1.3";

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
      "Discussion points collected across principles, grouped by category: implementation, governance-and-management, regulatory-adaptation",
    ),

  metadata: reportMetadataSchema,
});

export type HCGAnalysisReport = z.infer<typeof hcgAnalysisReportSchema>;

/** The single-pass strategy's model-facing report: drafts in place of the stored shapes. */
export const hcgReportDraftSchema = hcgAnalysisReportSchema.extend({
  assessmentSummary: assessmentSummaryDraftSchema,
  areaAssessments: z
    .array(areaDraftSchema)
    .describe(
      "Assessments for each of the 8 HCG principles, ordered by area number",
    ),
});
export type HCGReportDraft = z.infer<typeof hcgReportDraftSchema>;
