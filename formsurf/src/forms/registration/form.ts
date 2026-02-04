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
        content: `## Form Context
You are helping users complete a registration form.

## Guidance Focus
- Help users understand field requirements
- Suggest corrections for typos
- Never suggest or reveal password values
- Respect privacy preferences`,
      },
    ],
    tools: ["editFields", "highlightFields", "searchKnowledge"],
    // Knowledge collection is derived automatically from form ID: 'user-registration-docs'
    // See getKnowledgeCollection() in types.ts
    maxTokens: 500,
    temperature: 0.1, // Low temperature recommended for reliable tool calling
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
