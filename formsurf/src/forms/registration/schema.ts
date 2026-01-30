/**
 * Registration form Zod schema.
 *
 * Pure schema definition with field metadata for rendering
 * and AI interactions. Translation keys reference colocated
 * messages files.
 */

import { z } from "zod";

import { formRegistry } from "@/lib/schemas";

export const registrationSchema = z.object({
  firstName: z.string().min(1).max(50).register(formRegistry, {
    inputType: "text",
    labelKey: "registration.firstName.label",
    placeholderKey: "registration.firstName.placeholder",
    aiHint: "First/given name. Suggest corrections for common typos.",
  }),

  lastName: z.string().min(1).max(50).register(formRegistry, {
    inputType: "text",
    labelKey: "registration.lastName.label",
    placeholderKey: "registration.lastName.placeholder",
    aiHint: "Last/family name. Suggest corrections for common typos.",
  }),

  email: z.email().register(formRegistry, {
    inputType: "email",
    labelKey: "registration.email.label",
    descriptionKey: "registration.email.description",
    placeholderKey: "registration.email.placeholder",
    aiHint: "Validate email format. Suggest corrections for domain typos.",
    dependencies: ["firstName", "lastName"],
  }),

  password: z.string().min(8).max(100).register(formRegistry, {
    inputType: "password",
    labelKey: "registration.password.label",
    descriptionKey: "registration.password.description",
    aiHint: "Never suggest or display password values.",
  }),

  accountType: z.enum(["personal", "business"]).register(formRegistry, {
    inputType: "select",
    labelKey: "registration.accountType.label",
    descriptionKey: "registration.accountType.description",
    aiHint: 'If user mentions company/business context, suggest "business".',
    options: [
      {
        value: "personal",
        labelKey: "registration.accountType.options.personal",
      },
      {
        value: "business",
        labelKey: "registration.accountType.options.business",
      },
    ],
  }),

  companyName: z
    .string()
    .min(1)
    .max(100)
    .optional()
    .register(formRegistry, {
      inputType: "text",
      labelKey: "registration.companyName.label",
      placeholderKey: "registration.companyName.placeholder",
      aiHint: "Company name. Required for business accounts.",
      condition: {
        dependsOn: "accountType",
        operator: "equals",
        value: "business",
      },
    }),

  acceptTerms: z
    .boolean()
    .refine((val) => val, {
      message: "You must accept the terms",
    })
    .register(formRegistry, {
      inputType: "checkbox",
      labelKey: "registration.acceptTerms.label",
      descriptionKey: "registration.acceptTerms.description",
      aiHint: "Explain what the user is agreeing to if asked.",
    }),

  newsletter: z.enum(["all", "important", "none"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "registration.newsletter.label",
    descriptionKey: "registration.newsletter.description",
    aiHint: "Respect user privacy preferences.",
    options: [
      { value: "all", labelKey: "registration.newsletter.options.all" },
      {
        value: "important",
        labelKey: "registration.newsletter.options.important",
      },
      { value: "none", labelKey: "registration.newsletter.options.none" },
    ],
  }),
});

export type RegistrationFormData = z.infer<typeof registrationSchema>;
