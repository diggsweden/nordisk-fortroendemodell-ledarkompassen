/**
 * Client-safe schema registry for forms with client-side validation.
 *
 * Maps form ids to their Zod schemas for use with zodResolver in the
 * browser (per-page wizard validation + pre-submit checks). Import
 * schema modules ONLY — never a form.ts (server-only analyze imports).
 * Forms absent from this map keep server-action-only validation.
 */

import type { FieldValues } from "react-hook-form";
import type { z } from "zod";

import type { FormId } from "./form-ids";
import { wizardHcgSelfAssessmentSchema } from "./wizard-hcg-self-assessment/schema";

export const clientSchemas: Partial<
  Record<FormId, z.ZodType<FieldValues, FieldValues>>
> = {
  "wizard-hcg-self-assessment": wizardHcgSelfAssessmentSchema,
};
