/**
 * Zod schemas for field state types used in AI chat.
 */

import { z } from "zod";

/** Schema for field values */
export const FieldValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
]);

/** Schema for AI edit suggestions */
export const EditSuggestionSchema = z.object({
  status: z.enum(["pending", "confirmed", "rejected"]),
  /** Original field value before suggestion. Nullish (null or undefined) for empty/unfilled fields. */
  originalValue: FieldValueSchema.nullish(),
  suggestedValue: FieldValueSchema,
  reasoning: z.string().optional(),
});

/** Schema for field state sent to /api/chat */
export const FieldStateSchema = z.object({
  value: z.optional(FieldValueSchema),
  isHighlighted: z.boolean().optional(),
  editSuggestion: EditSuggestionSchema.nullable().optional(),
  fieldError: z.string().optional(),
});

/** Inferred types from schemas */
export type FieldValue = z.infer<typeof FieldValueSchema>;
export type EditSuggestion = z.infer<typeof EditSuggestionSchema>;
export type FieldState = z.infer<typeof FieldStateSchema>;
