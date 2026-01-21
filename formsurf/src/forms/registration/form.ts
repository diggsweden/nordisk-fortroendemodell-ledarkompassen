/**
 * Registration form definition with AI configuration
 * and colocated translation loading.
 */

import type { Form, Messages } from '../types';
import { registrationSchema } from './schema';

export const registrationForm: Form<typeof registrationSchema> = {
  id: 'user-registration',
  nameKey: 'registration.name',
  descriptionKey: 'registration.description',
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

  getMessages: async (locale: string): Promise<Messages> => {
    // Dynamic import of colocated translations
    const mod = await import(`./messages/${locale}.json`) as unknown as { default: Messages };
    return mod.default;
  },
};
