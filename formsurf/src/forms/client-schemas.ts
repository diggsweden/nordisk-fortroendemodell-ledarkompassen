/**
 * Client-safe schema registry for forms with client-side validation.
 *
 * Maps form ids to their Zod schemas for use with zodResolver in the
 * browser (per-page wizard validation + pre-submit checks). Import
 * schema modules ONLY — never a form.ts (server-only analyze imports).
 * Forms absent from this map keep server-action-only validation.
 */

import type { FieldValues } from "react-hook-form";
import { z } from "zod";

import type { FormId } from "./form-ids";
import { wizardHcgSelfAssessmentSchema } from "./wizard-hcg-self-assessment/schema";

/**
 * RHF represents untouched text inputs as "" and untouched radio groups as
 * null — the schemas model absence as undefined (matching the server, which
 * parses FormData where unchecked inputs are simply absent). Without this,
 * optional enums reject untouched radios with a raw "Invalid option" error
 * before the all-or-nothing superRefine sees them, and every skipped
 * question errors at final submit.
 */
function emptyToUndefined(values: unknown): unknown {
  if (values === null || typeof values !== "object") return values;
  return Object.fromEntries(
    Object.entries(values as Record<string, unknown>).map(([k, v]) => [
      k,
      v === "" || v === null ? undefined : v,
    ]),
  );
}

export const clientSchemas: Partial<
  Record<FormId, z.ZodType<FieldValues, FieldValues>>
> = {
  // Cast: z.preprocess types its input as unknown, which no longer
  // satisfies the FieldValues bound; the resolver only ever feeds it RHF
  // FieldValues objects.
  "wizard-hcg-self-assessment": z.preprocess(
    emptyToUndefined,
    wizardHcgSelfAssessmentSchema,
  ) as z.ZodType<FieldValues, FieldValues>,
};
