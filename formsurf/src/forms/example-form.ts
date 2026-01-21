/**
 * Example form demonstrating M-002 Schema Layer.
 *
 * Uses formRegistry for type-safe field metadata with
 * discriminated unions (select requires options, text doesn't allow them).
 */

import { z } from 'zod';

import { formRegistry } from '@/lib/schemas';

import type { Form } from './types';

export const registrationSchema = z.object({
  firstName: z.string().min(1).max(50).register(formRegistry, {
    inputType: 'text',
    labelKey: 'forms.registration.firstName.label',
    placeholderKey: 'forms.registration.firstName.placeholder',
    aiHint: 'First/given name. Suggest corrections for common typos.',
  }),

  lastName: z.string().min(1).max(50).register(formRegistry, {
    inputType: 'text',
    labelKey: 'forms.registration.lastName.label',
    placeholderKey: 'forms.registration.lastName.placeholder',
    aiHint: 'Last/family name. Suggest corrections for common typos.',
  }),

  email: z.email().register(formRegistry, {
    inputType: 'email',
    labelKey: 'forms.registration.email.label',
    descriptionKey: 'forms.registration.email.description',
    placeholderKey: 'forms.registration.email.placeholder',
    aiHint: 'Validate email format. Suggest corrections for domain typos.',
    dependencies: ['firstName', 'lastName'],
  }),

  password: z.string().min(8).max(100).register(formRegistry, {
    inputType: 'password',
    labelKey: 'forms.registration.password.label',
    descriptionKey: 'forms.registration.password.description',
    aiHint: 'Never suggest or display password values.',
  }),

  accountType: z.enum(['personal', 'business']).register(formRegistry, {
    inputType: 'select',
    labelKey: 'forms.registration.accountType.label',
    descriptionKey: 'forms.registration.accountType.description',
    aiHint: 'If user mentions company/business context, suggest "business".',
    options: [
      { value: 'personal', labelKey: 'forms.registration.accountType.options.personal' },
      { value: 'business', labelKey: 'forms.registration.accountType.options.business' },
    ],
  }),

  companyName: z.string().min(1).max(100).optional().register(formRegistry, {
    inputType: 'text',
    labelKey: 'forms.registration.companyName.label',
    placeholderKey: 'forms.registration.companyName.placeholder',
    aiHint: 'Company name. Required for business accounts.',
    condition: {
      dependsOn: 'accountType',
      operator: 'equals',
      value: 'business',
    },
  }),

  acceptTerms: z.boolean().refine((val) => val, {
    message: 'You must accept the terms',
  }).register(formRegistry, {
    inputType: 'checkbox',
    labelKey: 'forms.registration.acceptTerms.label',
    descriptionKey: 'forms.registration.acceptTerms.description',
    aiHint: 'Explain what the user is agreeing to if asked.',
  }),

  newsletter: z.enum(['all', 'important', 'none']).register(formRegistry, {
    inputType: 'radio',
    labelKey: 'forms.registration.newsletter.label',
    descriptionKey: 'forms.registration.newsletter.description',
    aiHint: 'Respect user privacy preferences.',
    options: [
      { value: 'all', labelKey: 'forms.registration.newsletter.options.all' },
      { value: 'important', labelKey: 'forms.registration.newsletter.options.important' },
      { value: 'none', labelKey: 'forms.registration.newsletter.options.none' },
    ],
  }),
});

export type RegistrationFormData = z.infer<typeof registrationSchema>;

export const registrationForm: Form<typeof registrationSchema> = {
  id: 'user-registration',
  nameKey: 'forms.registration.name',
  descriptionKey: 'forms.registration.description',
  schema: registrationSchema,
  aiConfiguration: {
    systemPrompt: `You are a helpful assistant guiding users through registration.

Your role:
- Help users understand field requirements
- Suggest corrections for typos
- Never suggest or reveal password values
- Respect privacy preferences

Use highlightField to draw attention, editField to suggest corrections.`,
    tools: [
      { name: 'editField', enabled: true },
      { name: 'highlightField', enabled: true },
      { name: 'navigateForm', enabled: false },
    ],
    maxTokens: 500,
    temperature: 0.7,
  },
};
