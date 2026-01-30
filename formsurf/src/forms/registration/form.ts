/**
 * Registration form definition with AI configuration
 * and colocated translation loading.
 */

import type { Form } from "../types";
import { registrationSchema } from "./schema";

export const registrationForm: Form<typeof registrationSchema> = {
  id: "user-registration",
  nameKey: "registration.name",
  descriptionKey: "registration.description",
  schema: registrationSchema,
  aiConfiguration: {
    systemPrompt: [
      {
        role: "system",
        content: `You are a helpful assistant guiding users through registration.

Your role:
- Help users understand field requirements
- Suggest corrections for typos
- Never suggest or reveal password values
- Respect privacy preferences

Use highlightField to draw attention, editField to suggest corrections.
Use searchKnowledge to find relevant information when users have questions about requirements, policies, or features.`,
      },
    ],
    tools: [
      { name: "editField", enabled: true },
      { name: "highlightField", enabled: true },
      { name: "searchKnowledge", enabled: true },
      { name: "navigateForm", enabled: false },
    ],
    // Knowledge collection is derived automatically from form ID: 'user-registration-docs'
    // See getKnowledgeCollection() in types.ts
    maxTokens: 500,
    temperature: 0.7,
  },
  messages: {
    en: () => import("./messages/en.json"),
    sv: () => import("./messages/sv.json"),
  },
  suggestions: {
    en: [
      "What is the minimum password length?",
      "Can I use a company email address?",
      "How do I reset my password?",
    ],
    sv: [
      "Vad är minsta längd för lösenord?",
      "Kan jag använda företags-e-postadress?",
      "Hur gör jag för att återställa mitt lösenord?",
    ],
  },
};
