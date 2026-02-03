# API Design & Tools

> Source of truth: [CLAUDE.md](../CLAUDE.md) sections "Main Deliverables", "Context Management"

---

## Chat API Endpoint

### `POST /api/chat`

The main AI chat endpoint for form assistance. The form ID is provided in the request body, keeping all request data in a single location for easier extension.

**Location**: `src/app/api/chat/route.ts`

**Implementation**: Effect-driven with `@prb/effect-next` for typed error handling and streaming.

### Request

```typescript
interface ChatRequest {
  formId: string;              // ID to look up server-side form definition
  fieldState: FieldStateRecord; // Current values + AI state per field
  messages: Message[];         // Conversation history
  currentStep?: number;        // Active step (multi-step forms)
  locale?: string;             // User's locale for AI response language
}

type FieldStateRecord = Record<string, FieldState>;

type FieldState = {
  value: FieldValue;
  isHighlighted?: boolean;
  editSuggestion?: string;
  fieldError?: string;
};

type FieldValue = string | string[] | boolean | number;

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}
```

> **Note**: The form schema and AI configuration (including system prompt) are loaded server-side using the `formId`. The client only sends field state, not the schema.

### Response

Streaming response using Vercel AI SDK v6 format.

```typescript
// Response is a ReadableStream
// Content-Type: text/event-stream
```

### Example

```typescript
const formId = 'tax-declaration-2024';

const response = await fetch('/api/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    formId,
    fieldState: {
      email: { value: '', fieldError: 'Email is required' },
      name: { value: 'John Doe' }
    } satisfies FieldStateRecord,
    messages: [{ role: 'user', content: 'Help me fill out the email field' }],
    locale: 'en'
  })
});

// Handle streaming response with Vercel AI SDK
import { useChat } from 'ai/react';

const { messages, append } = useChat({
  api: '/api/chat',
  body: { formId, fieldState, locale }
});
```

---

## Server-Side Context Assembly

The route handler loads the form definition and assembles context server-side.

```typescript
// Form definition (server-side only, from src/forms/*)
type Form = {
  schema: ZodObject;
  name: string;
  id: string;
  aiConfiguration: AIConfiguration;
};

type AIConfiguration = {
  tools?: AIToolConfiguration[];
  systemPrompt: string;  // Base system prompt for this form type
};

// Route handler assembles FormContext
export async function POST(request: Request) {
  const { formId, fieldState, messages, currentStep } = await request.json();
  const form = await getForm(formId);

  // form.schema — Zod definition (server-side only)
  // form.aiConfiguration.systemPrompt — Base prompt for this form
  // fieldState — Current values + AI state from client
}
```

The form schema remains server-side only. This ensures:
- Smaller payloads (no schema duplication per request)
- Schema definitions are the source of truth
- AI configuration (system prompts, tools) stays secure

---

## AI Tools

Tools are defined in `src/app/api/chat/tools.ts` and allow the AI to interact with the form.

### `editField`

Suggest edits to form fields based on user input.

```typescript
const editField = {
  name: 'editField',
  description: 'Suggest a value for a form field',
  parameters: z.object({
    fieldName: z.string().describe('Name of the field to edit'),
    suggestedValue: z.string().describe('The suggested value'),
    reasoning: z.string().describe('Why this value is suggested')
  }),
  execute: async ({ fieldName, suggestedValue, reasoning }) => {
    return {
      action: 'editSuggestion',
      fieldName,
      suggestedValue,
      reasoning
    };
  }
};
```

**UI Effect**: Displays suggestion below the field with accept/reject buttons.

---

### `highlightField`

Highlight a field to provide visual aid in response to user queries.

```typescript
const highlightField = {
  name: 'highlightField',
  description: 'Highlight a field to draw user attention',
  parameters: z.object({
    fieldName: z.string().describe('Name of the field to highlight'),
    message: z.string().describe('Message to display with highlight')
  }),
  execute: async ({ fieldName, message }) => {
    return {
      action: 'highlight',
      fieldName,
      message
    };
  }
};
```

**UI Effect**: Applies visual highlight styling and shows tooltip/message.

---

### `searchKnowledge`

Query the knowledge base for additional guidance.

```typescript
const searchKnowledge = {
  name: 'searchKnowledge',
  description: 'Search the knowledge base for relevant information',
  parameters: z.object({
    query: z.string().describe('Search query'),
    maxResults: z.number().optional().default(3)
  }),
  execute: async ({ query, maxResults }) => {
    const results = await chromaClient.query({
      collection: 'form-docs',
      query,
      nResults: maxResults
    });
    return {
      action: 'knowledgeResult',
      documents: results.documents
    };
  }
};
```

**UI Effect**: AI uses retrieved context to provide informed responses.

---

### `navigateForm`

Programmatically traverse multi-step forms.

```typescript
const navigateForm = {
  name: 'navigateForm',
  description: 'Navigate to a specific step in a multi-step form',
  parameters: z.object({
    step: z.number().describe('Step number to navigate to'),
    direction: z.enum(['next', 'previous', 'goto']).optional()
  }),
  execute: async ({ step, direction }) => {
    return {
      action: 'navigate',
      step,
      direction
    };
  }
};
```

**UI Effect**: Form advances/returns to specified step.

---

## Client-Side Tool Execution

Tool calls from the AI are executed on the client via the `useClientTools` hook, which provides ref-based callbacks that integrate with the field handler registry.

### `useClientTools` Hook

```typescript
const { highlightField, suggestEdit, navigateForm } = useClientTools();

// Each returns a ref containing a callback
highlightField.current(fieldId: string) => string;
suggestEdit.current(fieldId: string, value: FieldValue) => string;
navigateForm.current(direction: 'next' | 'previous') => string;
```

### Execution Flow

1. AI tool call arrives with `fieldId` and optional `value`
2. `useClientTools` calls `getHandler(fieldId)` from the registry
3. If handler exists, executes `handler.highlight()` or `handler.suggestEdit(value)`
4. If handler not found, returns error with list of available field IDs

### Return Values

Tools return descriptive strings that can be fed back to the AI:

| Return | Meaning |
|--------|---------|
| `'success'` | Tool executed successfully |
| `'fieldId "X" not found. Available fields: a, b, c'` | Field not registered |

### Why Refs?

Tool callbacks are stored in refs so they can be passed to AI SDK tool handlers without causing re-renders when tools execute. The refs are updated in a `useEffect` to always have access to the latest `getHandler`.

---

## System Prompts

System prompts are assembled from three layers, creating a clear hierarchy for AI behavior.

### Prompt Hierarchy

| Layer | Location | Heading Level | Purpose |
|-------|----------|---------------|---------|
| Global | `src/lib/ai/system-prompt.ts` | H1 (`# Core Rules`) | Security, scope, universal behavior |
| Form-Specific | `src/forms/*/form.ts` | H2 (`## Form Context`) | Domain expertise, form-specific guidance |
| Dynamic | `FormService.buildPromptContext()` | H2 (`## Form Information`) | Runtime state, field values |

### Global Prompt (H1)

The global prompt in `system-prompt.ts` establishes non-negotiable rules that apply to all forms:

- **Scope** - Form-related questions only, RAG-grounded responses
- **Security** - No prompt leakage, no persona switching
- **Data Handling** - Confidentiality, no sensitive data exposure
- **Response Guidelines** - Language, reasoning, tool usage
- **Field References** - Use labels (not names) in responses

This is merged with form-specific prompts via `mergeWithGlobalPrompt()`.

### Form-Specific Prompt (H2)

Each form defines specialized behavior using **H2 sections** that extend (not replace) the global prompt:

```typescript
// src/forms/ai-risk-assessment/form.ts
aiConfiguration: {
  systemPrompt: [
    {
      role: "system",
      content: `## Form Context
You are helping users complete an AI Risk Assessment form. You have expertise in EU AI Act and GDPR compliance.

## Guidance Focus
- Guide users through assessment questions
- Explain regulatory requirements when relevant
- Clarify terminology (social scoring, biometric identification)

## High-Risk Areas
Be particularly careful with:
- High-risk categories (critical infrastructure, healthcare)
- Prohibited practices (social scoring)`
    }
  ]
}
```

**Standard H2 sections for form prompts:**

| Section | Purpose | Required |
|---------|---------|----------|
| `## Form Context` | Brief description and domain expertise | Yes |
| `## Guidance Focus` | What to help users with | Yes |
| `## Domain-Specific Notes` | Additional form-specific rules | Optional |

### Dynamic Context (H2)

Added at runtime by `FormService.buildPromptContext()`:

- `## Form Information` - Form ID, current step, user locale
- `## Available Fields` - Field names with labels, types, and options (translated)
- `## Current Field State` - Current values, validation errors, pending suggestions

### Assembly Order

```
1. Global prompt (# Core Rules + ## sections)
2. Form-specific prompt (## Form Context + ## sections)
3. Dynamic context (## Form Information, ## Available Fields, ## Current Field State)
```

> **Key principle**: Global rules use H1 as the root. Form-specific and dynamic context use H2 to extend without conflicting with the global hierarchy.

---

## Rate Limiting

All AI endpoints are rate limited. See [PRODUCTION.md](./PRODUCTION.md).

```typescript
// Applied in route.ts
const { success } = await ratelimit.limit(identifier);
if (!success) {
  return new Response('Rate limited', { status: 429 });
}
```

---

## Error Responses

| Status | Meaning | Response |
|--------|---------|----------|
| 200 | Success | Streaming content |
| 400 | Bad request | `{ error: 'Invalid request body' }` |
| 429 | Rate limited | `{ error: 'Too many requests' }` |
| 500 | Server error | `{ error: 'Internal server error' }` |

```typescript
interface ErrorResponse {
  error: string;
  details?: unknown;
}
```
