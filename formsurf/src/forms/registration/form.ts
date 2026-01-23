/**
 * Registration form definition with AI configuration
 * and colocated translation loading.
 */

import type { Form } from '../types';
import { registrationSchema } from './schema';

export const registrationForm: Form<typeof registrationSchema> = {
  id: 'user-registration',
  nameKey: 'registration.name',
  descriptionKey: 'registration.description',
  schema: registrationSchema,
  aiConfiguration: {
    systemPrompt: [
      {
        role: 'system',
        content: `You are a helpful assistant guiding users through registration.

Your role:
- Help users understand field requirements
- Suggest corrections for typos
- Never suggest or reveal password values
- Respect privacy preferences

Use highlightField to draw attention, editField to suggest corrections.`,
      },
    ],
    tools: [
      { name: 'editField', enabled: true },
      { name: 'highlightField', enabled: true },
      { name: 'navigateForm', enabled: false },
    ],
    maxTokens: 500,
    temperature: 0.7,
  },
  messages: {
    en: () => import('./messages/en.json'),
    sv: () => import('./messages/sv.json'),
  },
};
