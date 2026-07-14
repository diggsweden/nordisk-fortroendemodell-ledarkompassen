/**
 * Wizard HCG Self-Assessment form Zod schema.
 *
 * This is the wizard validation copy of the HCG Self-Assessment schema, used
 * to validate the new multi-step wizard infrastructure against a real form
 * before cutting the original form over. Field names, enums, options, and
 * translation keys are identical to `src/forms/hcg-self-assessment/schema.ts`
 * (translations are reused from the original form).
 *
 * Section membership is registered per-field via `sectionKey` in
 * `.register()` metadata — the single source of truth, derived at validation
 * time via `getSectionFieldMap()` instead of a hand-maintained map.
 *
 * Assessment questions are optional — users can skip entire categories.
 * If any question in a category is answered, all questions in that category
 * must be answered (enforced by superRefine validation).
 */

import { z } from "zod";

import { formRegistry } from "@/lib/schemas";
import { getSchemaFieldMeta, getSectionFieldMap } from "@/lib/schemas/types";

const baseSchema = z.object({
  // =============================================================================
  // Context Questions (3 fields) — required
  // =============================================================================

  "project-description": z.string().min(1).register(formRegistry, {
    inputType: "textarea",
    labelKey: "fields.project-description.label",
    descriptionKey: "fields.project-description.description",
    placeholderKey: "fields.project-description.placeholder",
    aiHint:
      "Description of the initiative or service being assessed for human-centric governance",
    gridColumn: "full",
    sectionKey: "sections.context",
  }),

  "target-audience": z.string().min(1).register(formRegistry, {
    inputType: "textarea",
    labelKey: "fields.target-audience.label",
    descriptionKey: "fields.target-audience.description",
    placeholderKey: "fields.target-audience.placeholder",
    aiHint: "The end users, citizens, or groups the service/product is for",
    gridColumn: "full",
    sectionKey: "sections.context",
  }),

  "role-in-organization": z.string().min(1).register(formRegistry, {
    inputType: "textarea",
    labelKey: "fields.role-in-organization.label",
    descriptionKey: "fields.role-in-organization.description",
    placeholderKey: "fields.role-in-organization.placeholder",
    aiHint:
      "The respondent's role and position within the organization, to contextualize the assessment",
    gridColumn: "full",
    sectionKey: "sections.context",
  }),

  // =============================================================================
  // Prompt 1: Put human needs and everyday life at the centre (Questions 1-2, 17)
  // =============================================================================

  "q1-budget-for-involvement": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q1-budget-for-involvement.label",
      descriptionKey: "fields.q1-budget-for-involvement.description",
      aiHint:
        "Assesses whether a consistent budget and time is allocated for user involvement, testing, and improvements. Related to HCG Prompt 1: Put human needs and everyday life at the centre.",
      sectionKey: "sections.prompt-1",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q2-end-to-end-ownership": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q2-end-to-end-ownership.label",
      descriptionKey: "fields.q2-end-to-end-ownership.description",
      aiHint:
        "Assesses whether there is a clearly defined role responsible for the whole user journey across teams/agencies. Related to HCG Prompt 1.",
      sectionKey: "sections.prompt-1",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q17-data-driven-decisions": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q17-data-driven-decisions.label",
      descriptionKey: "fields.q17-data-driven-decisions.description",
      aiHint:
        "Assesses whether the organisation uses relevant information and insight to make decisions. Related to HCG Prompt 1: Put human needs and everyday life at the centre.",
      sectionKey: "sections.prompt-1",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  // =============================================================================
  // Prompt 2: Communicate clearly (Questions 3-4)
  // =============================================================================

  "q3-message-testing": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q3-message-testing.label",
      descriptionKey: "fields.q3-message-testing.description",
      aiHint:
        "Assesses whether messages and communication are regularly tested with real users. Related to HCG Prompt 2: Communicate clearly.",
      sectionKey: "sections.prompt-2",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q4-plain-language": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q4-plain-language.label",
      descriptionKey: "fields.q4-plain-language.description",
      aiHint:
        "Assesses whether all messages about rights, obligations, purpose and next steps are in plain language and tested. Related to HCG Prompt 2.",
      sectionKey: "sections.prompt-2",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  // =============================================================================
  // Prompt 3: Give people a seamless experience (Questions 5-7)
  // =============================================================================

  "q5-journey-owner-mandate": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q5-journey-owner-mandate.label",
      descriptionKey: "fields.q5-journey-owner-mandate.description",
      aiHint:
        "Assesses whether the service journey owner has the mandate and authority to address cross-agency issues. Related to HCG Prompt 3: Give people a seamless experience.",
      sectionKey: "sections.prompt-3",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q6-no-repeat-information": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q6-no-repeat-information.label",
      descriptionKey: "fields.q6-no-repeat-information.description",
      aiHint:
        "Assesses whether users can move through the process without repeating information. Related to HCG Prompt 3.",
      sectionKey: "sections.prompt-3",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q7-consistent-experience": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q7-consistent-experience.label",
      descriptionKey: "fields.q7-consistent-experience.description",
      aiHint:
        "Assesses whether the organisation pays attention to consistency of user experience across teams and agencies as an important quality marker, and what evidence and insight inform that assessment. Related to HCG Prompt 3.",
      sectionKey: "sections.prompt-3",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  // =============================================================================
  // Prompt 4: Ask once and re-use (Questions 8-10)
  // =============================================================================

  "q8-data-reuse-extent": z
    .enum(["1", "2", "3", "4", "5", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q8-data-reuse-extent.label",
      descriptionKey: "fields.q8-data-reuse-extent.description",
      aiHint:
        "Assesses the extent to which the organisation re-uses existing data lawfully to pre-fill information or deliver services proactively. Related to HCG Prompt 4: Ask once and re-use.",
      sectionKey: "sections.prompt-4",
      options: [
        { value: "1", labelKey: "common.extent.not-at-all" },
        { value: "2", labelKey: "common.extent.small-extent" },
        { value: "3", labelKey: "common.extent.some-extent" },
        { value: "4", labelKey: "common.extent.great-extent" },
        { value: "5", labelKey: "common.extent.very-great-extent" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q9-legal-competence": z
    .enum(["a", "b", "c", "d", "e", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q9-legal-competence.label",
      descriptionKey: "fields.q9-legal-competence.description",
      aiHint:
        "Assesses whether the organisation has the legal competence to handle data reuse and consent in the initiative — specifically the legal basis, consent mechanisms, and plain-language communication to users. Related to HCG Prompt 4.",
      sectionKey: "sections.prompt-4",
      options: [
        { value: "a", labelKey: "fields.q9-legal-competence.options.a" },
        { value: "b", labelKey: "fields.q9-legal-competence.options.b" },
        { value: "c", labelKey: "fields.q9-legal-competence.options.c" },
        { value: "d", labelKey: "fields.q9-legal-competence.options.d" },
        { value: "e", labelKey: "fields.q9-legal-competence.options.e" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q10-data-quality-budget": z
    .enum(["yes", "no", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q10-data-quality-budget.label",
      descriptionKey: "fields.q10-data-quality-budget.description",
      aiHint:
        "Assesses whether there is a dedicated budget and capacity for maintaining data quality. Related to HCG Prompt 4.",
      sectionKey: "sections.prompt-4",
      options: [
        { value: "yes", labelKey: "common.options.yes" },
        { value: "no", labelKey: "common.options.no" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  // =============================================================================
  // Prompt 5: Be efficient and predictable (Questions 11-13)
  // =============================================================================

  "q11-upfront-transparency": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q11-upfront-transparency.label",
      descriptionKey: "fields.q11-upfront-transparency.description",
      aiHint:
        "Assesses whether users can easily see essential steps, decisions, and information upfront. Related to HCG Prompt 5: Be efficient and predictable.",
      sectionKey: "sections.prompt-5",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q12-human-checks": z
    .enum(["yes", "no", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q12-human-checks.label",
      descriptionKey: "fields.q12-human-checks.description",
      aiHint:
        "Assesses whether human checks and user feedback are built in to identify where automation may cause bias. Related to HCG Prompt 5.",
      sectionKey: "sections.prompt-5",
      options: [
        { value: "yes", labelKey: "common.options.yes" },
        { value: "no", labelKey: "common.options.no" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q13-journey-owner-budget": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q13-journey-owner-budget.label",
      descriptionKey: "fields.q13-journey-owner-budget.description",
      aiHint:
        "Assesses whether the service journey owner has sufficient budget and resources. Related to HCG Prompt 5.",
      sectionKey: "sections.prompt-5",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  // =============================================================================
  // Prompt 6: Ensure inclusiveness — leave no one behind (Questions 14-15)
  // =============================================================================

  "q14-stakeholder-cooperation": z
    .enum(["yes", "no", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q14-stakeholder-cooperation.label",
      descriptionKey: "fields.q14-stakeholder-cooperation.description",
      aiHint:
        "Assesses whether the organisation cooperates with and continuously involves relevant stakeholders. Related to HCG Prompt 6: Ensure inclusiveness.",
      sectionKey: "sections.prompt-6",
      options: [
        { value: "yes", labelKey: "common.options.yes" },
        { value: "no", labelKey: "common.options.no" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q15-offline-routes": z
    .enum(["1", "2", "3", "4", "5", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      optionsColumns: 1,
      labelKey: "fields.q15-offline-routes.label",
      descriptionKey: "fields.q15-offline-routes.description",
      aiHint:
        "Assesses whether assisted or offline routes deliver the same outcomes without extra burden. Related to HCG Prompt 6.",
      sectionKey: "sections.prompt-6",
      options: [
        { value: "5", labelKey: "common.likert.strongly-agree" },
        { value: "4", labelKey: "common.likert.agree" },
        { value: "3", labelKey: "common.likert.neither" },
        { value: "2", labelKey: "common.likert.disagree" },
        { value: "1", labelKey: "common.likert.strongly-disagree" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  // =============================================================================
  // Prompt 7: Think ahead and work proactively (Questions 16, 19)
  // =============================================================================

  "q16-innovation-function": z
    .enum(["yes", "no", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q16-innovation-function.label",
      descriptionKey: "fields.q16-innovation-function.description",
      aiHint:
        "Assesses whether the organisation has a dedicated function for experimentation and innovation. Related to HCG Prompt 7: Think ahead and work proactively.",
      sectionKey: "sections.prompt-7",
      options: [
        { value: "yes", labelKey: "common.options.yes" },
        { value: "no", labelKey: "common.options.no" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q19-future-scenarios": z
    .enum(["yes", "no", "dont-know", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q19-future-scenarios.label",
      descriptionKey: "fields.q19-future-scenarios.description",
      aiHint:
        "Assesses whether the organisation has defined relevant future needs or scenarios. Related to HCG Prompt 7: Think ahead and work proactively.",
      sectionKey: "sections.prompt-7",
      options: [
        { value: "yes", labelKey: "common.options.yes" },
        { value: "no", labelKey: "common.options.no" },
        { value: "dont-know", labelKey: "common.options.dont-know" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  // =============================================================================
  // Prompt 8: Safeguard privacy and transparency (Questions 20-22, 18)
  // =============================================================================

  "q20-service-explanation": z
    .enum(["yes-automatically", "partially-on-request", "no", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q20-service-explanation.label",
      descriptionKey: "fields.q20-service-explanation.description",
      aiHint:
        "Assesses whether end users get information on why they were contacted or delivered a service, in plain language. Related to HCG Prompt 8: Safeguard privacy and transparency.",
      sectionKey: "sections.prompt-8",
      options: [
        {
          value: "yes-automatically",
          labelKey: "common.options.yes-automatically",
        },
        {
          value: "partially-on-request",
          labelKey: "common.options.partially-on-request",
        },
        { value: "no", labelKey: "common.options.no" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q21-readability-practices": z
    .enum(["yes", "no", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q21-readability-practices.label",
      descriptionKey: "fields.q21-readability-practices.description",
      aiHint:
        "Assesses whether recognized practices are used to ensure readability and understanding (e.g., plain-language guidelines, user testing). Related to HCG Prompt 8.",
      sectionKey: "sections.prompt-8",
      options: [
        { value: "yes", labelKey: "common.options.yes" },
        { value: "no", labelKey: "common.options.no" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q22-privacy-info-available": z
    .enum(["yes", "no", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q22-privacy-info-available.label",
      descriptionKey: "fields.q22-privacy-info-available.description",
      aiHint:
        "Assesses whether information about privacy, rights and transparency is available for the end-user. Related to HCG Prompt 8.",
      sectionKey: "sections.prompt-8",
      options: [
        { value: "yes", labelKey: "common.options.yes" },
        { value: "no", labelKey: "common.options.no" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),

  "q18-user-opt-out": z
    .enum(["yes-automatically", "partially-on-request", "no", "not-relevant"])
    .optional()
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.q18-user-opt-out.label",
      descriptionKey: "fields.q18-user-opt-out.description",
      aiHint:
        "Assesses whether users can easily opt out, correct data, or change preferences. Related to HCG Prompt 8: Safeguard privacy and transparency.",
      sectionKey: "sections.prompt-8",
      options: [
        {
          value: "yes-automatically",
          labelKey: "common.options.yes-automatically",
        },
        {
          value: "partially-on-request",
          labelKey: "common.options.partially-on-request",
        },
        { value: "no", labelKey: "common.options.no" },
        { value: "not-relevant", labelKey: "common.options.not-relevant" },
      ],
    }),
});

/**
 * Sections exempt from all-or-nothing (individually required fields).
 *
 * Defensive: today every context field is required, so a partially answered
 * context section already fails base parsing and the all-or-nothing rule
 * never observes it. The exclusion only changes behavior if an excluded
 * section's fields ever become optional — kept and documented so the
 * intended semantics survive the eventual back-port to the original form.
 * The invariant that each key here names a real section in the derived map
 * is pinned by the schema tests.
 */
const ALL_OR_NOTHING_EXCLUDED = new Set(["sections.context"]);

// Derive section membership from the registry — single source of truth,
// replaces the old hand-maintained sectionFields map. Schemas are static
// module consts, so this only needs to run once.
const sectionFields = getSectionFieldMap(baseSchema);

export const wizardHcgSelfAssessmentSchema = baseSchema.superRefine(
  (data, ctx) => {
    // Validate: if any question in a section is answered, all must be answered.
    const record = data as Record<string, unknown>;

    for (const [sectionKey, fields] of Object.entries(sectionFields)) {
      if (ALL_OR_NOTHING_EXCLUDED.has(sectionKey)) continue;

      const answered = fields.filter(
        (f) => record[f] !== undefined && record[f] !== null,
      );
      const unanswered = fields.filter(
        (f) => record[f] === undefined || record[f] === null,
      );

      // Section is partially complete — some answered, some not. No literal
      // message: the i18nKey param is resolved by createI18nErrorMap, which
      // every production parse attaches (client resolver + server action).
      if (answered.length > 0 && unanswered.length > 0) {
        for (const field of unanswered) {
          ctx.addIssue({
            code: "custom",
            path: [field],
            params: { i18nKey: "forms.validation.answerAllInSection" },
          });
        }
      }
    }
  },
);

export type WizardHcgSelfAssessmentFormData = z.infer<
  typeof wizardHcgSelfAssessmentSchema
>;

/**
 * Field ids whose RHF empty sentinel must be normalized to `undefined`
 * before client validation. Scoped to the optional-enum inputs (radio,
 * select): RHF holds an untouched radio group as `null` and an untouched
 * select as `""`, neither of which `.optional().enum()` accepts, so
 * without this every skipped question errors with a raw "Invalid option"
 * before the all-or-nothing superRefine runs.
 *
 * Deliberately EXCLUDES text/textarea and checkbox:
 * - required strings keep `""` so they fail `.min(1)` with a "too small"
 *   message matching the server (which parses FormData where an empty
 *   textarea is present as `""`, not absent);
 * - checkbox holds a real `boolean` — `false` is a meaningful answer, not
 *   absence, so it must never be coerced away.
 *
 * Derived from the registry `inputType` metadata (single source of truth),
 * off `baseSchema` because `.shape` is unavailable on the superRefined
 * ZodEffects.
 */
const OPTIONAL_ENUM_FIELDS = new Set(
  [...getSchemaFieldMeta(baseSchema)]
    .filter(
      ([, meta]) => meta.inputType === "radio" || meta.inputType === "select",
    )
    .map(([name]) => name),
);

function normalizeOptionalEnums(values: unknown): unknown {
  if (values === null || typeof values !== "object") return values;
  return Object.fromEntries(
    Object.entries(values as Record<string, unknown>).map(([k, v]) => [
      k,
      OPTIONAL_ENUM_FIELDS.has(k) && (v === "" || v === null) ? undefined : v,
    ]),
  );
}

/**
 * Client-validation copy of the schema: normalizes RHF's optional-enum
 * empty sentinels before parsing. Used by the clientSchemas registry for
 * in-browser (per-page wizard + pre-submit) validation.
 */
export const wizardHcgSelfAssessmentClientSchema = z.preprocess(
  normalizeOptionalEnums,
  wizardHcgSelfAssessmentSchema,
);
