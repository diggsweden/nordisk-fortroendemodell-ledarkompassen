# API Design & Tools

> Source of truth: [CLAUDE.md](../CLAUDE.md) sections "Main Deliverables", "Context Management"

---

## Chat API Endpoint

### `POST /api/chat`

The main AI chat endpoint for form assistance.

**Location**: `src/app/api/chat/route.ts`

### Request

```typescript
interface ChatRequest {
  messages: Message[];
  formContext: FormContext;
}

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}
```

### Response

Streaming response using Vercel AI SDK v6 format.

```typescript
// Response is a ReadableStream
// Content-Type: text/event-stream
```

### Example

```typescript
const response = await fetch('/api/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    messages: [{ role: 'user', content: 'Help me fill out the email field' }],
    formContext: {
      schema: formSchema,
      currentState: formState,
      focusedField: 'email',
      validationErrors: {}
    }
  })
});

// Handle streaming response
const reader = response.body.getReader();
```

---

## FormContext Interface

The context object passed to the AI with each request.

```typescript
interface FormContext {
  schema: ZodSchemaWithMeta;     // Full form definition with metadata
  currentState: FormState;       // Current field values and states
  currentStep?: number;          // Active step (multi-step forms)
  focusedField?: string;         // Currently focused field name
  validationErrors: FieldErrors; // Active validation errors
}

interface FormState {
  [fieldName: string]: {
    value: unknown;
    isHighlighted: boolean;
    editSuggestion?: string;
  };
}

interface FieldErrors {
  [fieldName: string]: string;
}
```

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

## Tool Response Schema

All tools return a consistent response format.

```typescript
interface ToolResponse {
  action: 'editSuggestion' | 'highlight' | 'knowledgeResult' | 'navigate';
  fieldName?: string;
  [key: string]: unknown;
}
```

### Handling Tool Responses

```typescript
// In the client
const handleToolCall = (response: ToolResponse) => {
  switch (response.action) {
    case 'editSuggestion':
      setFieldSuggestion(response.fieldName, response.suggestedValue);
      break;
    case 'highlight':
      setFieldHighlight(response.fieldName, true);
      break;
    case 'navigate':
      setCurrentStep(response.step);
      break;
  }
};
```

---

## System Prompts

Defined in `src/app/api/chat/prompt.ts`.

### Structure

```typescript
const buildSystemPrompt = (formContext: FormContext) => `
You are an AI assistant helping users complete forms.

## Form Information
${JSON.stringify(formContext.schema)}

## Current State
- Focused field: ${formContext.focusedField || 'none'}
- Current step: ${formContext.currentStep || 1}
- Errors: ${JSON.stringify(formContext.validationErrors)}

## Available Tools
- editField: Suggest values for form fields
- highlightField: Draw attention to specific fields
- searchKnowledge: Query the knowledge base
- navigateForm: Move between form steps

## Guidelines
- Use tools to interact with the form
- Always explain your suggestions
- Be concise and helpful
`;
```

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
