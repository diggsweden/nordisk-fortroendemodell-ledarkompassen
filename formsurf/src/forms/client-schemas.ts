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
import { wizardHcgSelfAssessmentClientSchema } from "./wizard-hcg-self-assessment/schema";

export const clientSchemas: Partial<
  Record<FormId, z.ZodType<FieldValues, FieldValues>>
> = {
  // Each client schema normalizes RHF's empty sentinels for its own
  // optional-enum fields before parsing (see the schema module). Cast:
  // z.preprocess types its input as unknown, which no longer satisfies the
  // FieldValues bound; the resolver only ever feeds it RHF FieldValues.
  "wizard-hcg-self-assessment":
    wizardHcgSelfAssessmentClientSchema as z.ZodType<FieldValues, FieldValues>,
};
