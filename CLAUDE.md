# AI-Assisted Forms Framework

> An application for building AI-assisted forms with real-time guidance, voice interactions, and intelligent dynamic analysis via structured output generation.

## Quick Reference

| Category | Details |
|----------|---------|
| **Stack** | Next.js 16, TypeScript, Tailwind, shadcn/ui |
| **AI** | Vercel AI SDK v6, ChromaDB (RAG), LiveKit (voice) |
| **Forms** | Zod v4 + React Hook Form |
| **Error Handling** | Effect library |
| **i18n** | next-intl |
| **Package Manager** | pnpm (preferred) |
| **Testing** | Vitest + @testing-library/react (unit), Playwright (e2e) |
| **Security** | Arcjet (bot protection), Upstash (rate limiting), `@t3-oss/env-nextjs` (env validation) |
| **Caching** | Upsun hosted Redis-like (Valkey), Next.js ISR, LRU |
| **Deploy** | Upsun (primary), Kubernetes (supported) |

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                      Client Layer                           │
│  React UI → React Hook Form → AI-Wrapped Inputs             │
└─────────────────────┬───────────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────────┐
│                      API Layer                              │
│  /api/chat/route.ts → tools.ts → prompt.ts                  │
└─────────────────────┬───────────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────────┐
│                      AI Layer                               │
│  Vercel AI SDK v6 → LLM Provider                            │
│         ↓                                                   │
│  ChromaDB (RAG) ← Document embeddings                       │
└─────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
src/
├── forms/                 # Form definitions (according to specification below)
├── app/
│   ├── api/chat/          # AI chat endpoint
│   │   ├── route.ts       # Streaming chat handler
│   │   └── tools.ts       # AI tool definitions
│   └── [locale]/          # i18n routes
├── components/
│   ├── ui/                # shadcn components
│   └── inputs/            # AI-interactable inputs
│       └── wrapper/       # Input wrapper components
├── hooks/
│   ├── useFieldState.tsx    # Per-field state hook (RHF + AI state)
│   ├── useFieldHandlers.tsx # Ref-based handler registry for AI tools
│   ├── useClientTools.tsx   # AI tool execution bridge (calls handlers)
│   ├── useFormContext.tsx   # Typed form context wrapper
│   ├── useChatContext.tsx   # Chat state + payload builder for API calls
│   └── types.ts             # Shared hook types
├── lib/
│   ├── effect/            # Effect error handling utilities
│   ├── ai/
│   │   ├── guardrails.ts  # AI input/output guardrails
│   │   └── cost-control.ts # LLM spend tracking
│   ├── rate-limit.ts      # Rate limiting utilities
│   ├── cache.ts           # Caching strategies
│   └── fingerprint.ts     # Request fingerprinting
├── env.mjs                # Environment validation (build-time)
├── middleware.ts          # Edge middleware (bot protection)
└── messages/              # NextIntl translation files
```

---

## Key Conventions

### Form management

```typescript
type Form = {
  schema: ZodObject;
  name: string;   // Human readable name for page metadata
  id: string;     // Used for matching an incoming request
  aiConfiguration: AIConfiguration;
};

type AIConfiguration = {
  tools?: AIToolConfiguration[];
  systemPrompt: string;
  [..]
}

// Attached to Zod fields via .meta() for rendering configuration
type ZodFieldMeta = {
  inputType: "text" | "select";
  options?: string[]; // Required for "select", "radios", etc.
  label: string;
  description?: string;
  dependencies?: string[]; // Field names this field depends on
};
```

### AI-Wrapped Inputs

All form inputs use `src/components/inputs/wrapper/` to:
- Reflect AI suggestions in the UI
- Handle AI-driven field focus and highlighting and editSuggestions
- Display real-time validation feedback

#### Rendering Optimization Architecture

The form system is designed to prevent cascading re-renders when:
1. Users type in any field (keystroke isolation)
2. AI tools suggest edits or highlight fields (per-field updates only)
3. AI responses stream back from the server

**Key Principle**: React Hook Form handles values via refs (no re-renders), while AI state (suggestions, highlights) is isolated per-field via local state.

```
┌──────────────────────────────────────────────────────────────┐
│                    FieldHandlersProvider                     │
│  Ref-based registry (no state) for AI tool → field calls     │
└─────────────────────┬────────────────────────────────────────┘
                      │ getHandler(fieldId)
┌─────────────────────▼────────────────────────────────────────┐
│              useFieldState (per field)                       │
│  ┌──────────────────┐  ┌──────────────────────────────────┐  │
│  │ RHF useController│  │ Local State (isolated)           │  │
│  │ - value (ref)    │  │ - isHighlighted                  │  │
│  │ - onChange       │  │ - editSuggestion                 │  │
│  │ - error          │  │ - confirm/reject callbacks       │  │
│  └──────────────────┘  └──────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

#### Hook Specifications

##### `useFieldHandlers` — Ref-Based Handler Registry

Context provider that stores field handlers in a `Map` ref (not state). AI tools call handlers directly without triggering provider re-renders.

```typescript
type FieldHandler = {
  suggestEdit: (value: FieldValue) => void;  // AI suggests a value
  highlight: () => void;                      // AI highlights field
  getMetadata: () => FieldMetadata;           // Get current AI state
};

// Provider API
const {
  registerHandler,   // Called by useFieldState on mount
  unregisterHandler, // Called on unmount
  getHandler,        // AI tools use this to call field handlers
  getAllFieldIds,    // List all registered fields
  getAllMetadata,    // Collect AI state for context building
} = useFieldHandlers();
```

**Why refs, not state**: When an AI tool calls `getHandler(fieldId).suggestEdit(value)`, only that specific field re-renders. The registry itself never re-renders.

##### `useFieldState<T>` — Per-Field State Hook

Combines RHF's `useController` with local AI state. Each field manages its own suggestion/highlight state independently.

```typescript
const {
  // RHF field props (ref-based, no re-render on keystroke)
  value,
  onChange,
  onBlur,
  ref,
  error,

  // AI state (local, isolated per-field)
  isHighlighted,
  editSuggestion,      // { status, originalValue, suggestedValue }
  confirmEditSuggestion,
  rejectEditSuggestion,
  clearHighlight,
} = useFieldState<string>('fieldName');
```

**Registration pattern**: On mount, registers handlers with `FieldHandlersProvider`. AI tools look up handlers by field ID and call them directly.

```typescript
// Inside useFieldState
useEffect(() => {
  registerHandler(fieldId, {
    suggestEdit: (suggestedValue) => {
      setEditSuggestion({ status: 'pending', originalValue, suggestedValue });
      setValue(fieldId, suggestedValue); // Update RHF
    },
    highlight: () => setIsHighlighted(true),
    getMetadata: () => metadataRef.current,
  });
  return () => unregisterHandler(fieldId);
}, [fieldId, ...]);
```

##### `useClientTools` — AI Tool Execution Bridge

Provides ref-based callbacks for executing AI tools on the client. When an AI tool call arrives (e.g., from a streaming response), this hook looks up the target field's handler and executes the appropriate method.

```typescript
const { highlightField, suggestEdit, navigateForm } = useClientTools();

// Each returns a ref containing a callback
highlightField.current(fieldId: string) => string;      // Returns 'success' or error message
suggestEdit.current(fieldId: string, value: FieldValue) => string;
navigateForm.current(direction: 'next' | 'previous') => string;
```

**Execution flow**:
1. AI tool call arrives with `fieldId` and optional `value`
2. `useClientTools` calls `getHandler(fieldId)` from the registry
3. If handler exists, executes `handler.highlight()` or `handler.suggestEdit(value)`
4. If handler not found, returns error with list of available field IDs

**Why refs**: Tool callbacks are stored in refs so they can be passed to AI SDK tool handlers without causing re-renders when tools execute. The refs are updated in a `useEffect` to always have access to the latest `getHandler`.

**Error handling**: Returns descriptive strings that can be fed back to the AI:
- `'success'` — Tool executed successfully
- `'fieldId "X" not found. Available fields: a, b, c'` — Field not registered

#### Input Components

Forms are rendered from Zod configurations with metadata using wrapped inputs that allow AI tool-caused state effects.

**Pattern**: All inputs use `AIInputWrapper` which consumes `useFieldState` and provides:
- `isHighlighted` — Visual highlighting when AI references a field
- `editSuggestion` — Display AI-generated suggestions with accept/reject UI
- `error` — Real-time validation error display with `role="alert"`

#### Type Definitions

**Shared value type** for all form fields:

```typescript
type FieldValue = string | string[] | boolean | number;
```

**AI suggestion state** for pending/confirmed/rejected edits:

```typescript
type EditSuggestion = {
  status: 'pending' | 'confirmed' | 'rejected';
  originalValue: FieldValue;
  suggestedValue: FieldValue;
};
```

**Internal hook state** — returned by `getMetadata()`, used for render isolation:

```typescript
type FieldMetadata = {
  isHighlighted: boolean;
  editSuggestion: EditSuggestion | null;
};
```

**API payload structure** — sent to `/api/chat`, combines RHF value with AI state:

```typescript
type Field = {
  value: FieldValue;
  isHighlighted?: boolean;
  editSuggestion?: string; // Includes _pending_ edit suggestions if any exist.
};
```

The distinction: `FieldMetadata` is what handlers store internally (AI state only). `Field` is what gets sent to the server (value + AI state merged).

### Error Handling (Effect)

Use Effect for explicit, typed error handling. No silent failures. Define services and layers in accordance with Effect best practices and structure the application around Effect style typed error handling and dependency injection support.

```typescript
import { Effect, pipe } from 'effect';

const result = pipe(
  fetchData(),
  Effect.mapError(handleError),
  Effect.runPromise
);
```

### Testing Philosophy

- Test **only repository code**, not pnpm package internals
- Focus on meaningful integration tests
- Vitest for unit tests, Playwright for e2e
- Accessibility testing with axe-core

---

## Main Deliverables
The core application consists of an AI agent built with the AI-SDK and a form that is interactive by the AI agent via tool calls. The AI has context of the form at all times when queried by the user

### Agent & Form Context Configuration
AI Agent configurations should be coupled to form configurations since they need to be explicitly defined to handle questions for any given form effectively.

### AI Chat
The application should contain a chat module with a selection of tools that allow for manipulating the state of the form. The AI exists to provide assistance for the users of the form in various ways, it is deeply knowledgeable on the contents of the form via knowledge base configurations, carefully crafted system prompts and form schema metadata fields.

#### Voice Mode
LiveKit integration for running LLM voice pipelines, this should be a toggle in the user interface to enable the feature. 

#### Tools
- editField -> for suggesting edits to the form based on user input
- highlightField -> for highlighting fields and provide visual aid in response to user queries
- searchKnowledge -> in circumstances where there is an external body of knowledge attached to the form to provide additional guidance
- navigateForm -> for programmatically traversing multi step forms

### Zod-Configuration Rendered Forms
Forms are defined as Zod v4 schemas with `ZodFieldMeta` attached via `.meta()` for rendering configuration (inputType, label, options). Runtime AI state (`FieldMetadata`: highlights, suggestions) is managed separately by hooks.

### Context Management

The core challenge is providing the right context to the AI at any moment. The system manages context at multiple levels:

**Context Layers**:

| Layer | Source | Location | Updates |
|-------|--------|----------|---------|
| **Form Schema** | Zod definition with `.meta()` | Server (`src/forms/*`) | Static (per form type) |
| **Field State** | React Hook Form values + AI state | Client → Server | Real-time (on change) |
| **Current Step** | Multi-step form navigation | Client → Server | On step change |
| **Conversation** | Chat history with AI | Client → Server | Per message |
| **Knowledge Base** | ChromaDB RAG retrieval | Server | Per query (relevant chunks) |

#### Client → Server Payload

The client **never** sends the full form schema. It sends only:

```typescript
interface ChatRequest {
  formId: string;              // ID to look up server-side form definition
  fieldState: FieldState;      // Current values + AI state
  messages: Message[];         // Conversation history
  currentStep?: number;        // Active step (multi-step forms)
}

// Map of field IDs to their current state (value + AI metadata)
type FieldState = Record<string, Field>;
```

**Collecting Field State** (client-side): Combine RHF values with AI metadata before sending:

```typescript
const { getValues } = useFormContext();
const { getAllMetadata } = useFieldHandlers();

// Build fieldState payload
const rhfValues = getValues();
const aiMetadata = getAllMetadata();
const fieldState = Object.keys(rhfValues).reduce((acc, fieldId) => {
  acc[fieldId] = {
    value: rhfValues[fieldId],
    ...aiMetadata[fieldId],
  };
  return acc;
}, {} as FieldState);
```

#### Server-Side Context Assembly

The route handler loads the form definition using the `formId` from the request:

```typescript
async function getForm(formId: string): Promise<Form> {
  return await import(`@/forms/${formId}`);
}

export async function POST(request: Request) {
  const { formId, fieldState, messages, currentStep } = await request.json();
  const form = await getForm(formId);
  
  // form.schema — Zod definition (server-side only)
  // form.aiConfiguration — tools, systemPrompt, etc.
  // fieldState — current values + AI state from client
}
```

The form schema remains server-side only. This ensures:
- Smaller payloads (no schema duplication per request)
- Schema definitions are the source of truth
- AI configuration (system prompts, tools) stays secure

**Context Window Strategy**: For large forms, prioritize context in this order:
1. Currently focused field + its dependencies
2. Fields with validation errors
3. Current step fields (multi-step forms)
4. Recently modified fields
5. Full form (if context allows)

### Analysis Page
We should be able to define an analysis page for a given form where we via structured output can generate an analysis report for the form in question using the data in the form. 

### Form Management
The application should support switching between form & agent configurations smoothly and easily creating and managing new forms and agent configurations for varying use cases such as "tax declarations", "surveys", "building permit forms" etc.

---

## Common Commands

```bash
# Development
pnpm run dev              # Start dev server
pnpm run build            # Production build
pnpm run lint             # ESLint check
pnpm run typecheck        # TypeScript check

# Testing
pnpm run test             # Vitest unit tests
pnpm run test:e2e         # Playwright e2e tests
pnpm run test:a11y        # Accessibility tests

# ChromaDB (local)
docker compose up chroma # Start ChromaDB
pnpm run ingest           # Ingest documents
```

---

## Do NOT

- Use `jsonwebtoken` (CommonJS issues) — use `jose` instead
- Test external library internals
- Ignore TypeScript errors with `@ts-ignore`
- Create only an index.ts(x) in a subdirectory, use named files, re-exporting from an index file only if necessary.
- Use accessibility attributes when a native HTML element exists for the role.
- Skip accessibility attributes on interactive elements
- Use inline styles — use Tailwind classes
- Store AI field state (highlights, suggestions) in form-level or provider-level state — this causes full form re-renders
- Bypass `useFieldState` hook for input components — always use it to maintain render isolation
- Use `useState` in `FieldHandlersProvider` — the handler registry must remain ref-based to prevent cascading re-renders when AI tools are invoked

---

## Optional Enhancements

These tools are recommended for specific scenarios but not required for basic functionality.

### Observability (Production)

Use `@vercel/otel` for OpenTelemetry instrumentation when deploying to production.

```bash
pnpm i @opentelemetry/api @vercel/otel
```

### Durable Workflows (Long-Running Processes)

Use [Workflow DevKit](https://useworkflow.dev/) for multi-step processes that need:
- Automatic retries and state persistence
- Sleep/suspend without consuming resources
- Step-by-step observability

```typescript
export async function formSubmissionWorkflow(formId: string) {
  "use workflow";
  
  const data = await validateForm(formId);
  const analysis = await runAIAnalysis(data);
  await sleep("1 hour");  // Wait for human review
  await finalizeSubmission(formId, analysis);
}
```

---

### Authentication (Deep Integration)

Use [Better Auth](https://www.better-auth.com/) when you need:
- Fine-grained auth control beyond simple OAuth
- Multi-tenant or organization-based access
- Custom session handling with form-level permissions

```bash
pnpm i better-auth
```

---

## 🔒 Security & Hardening

> Security is paramount. Every production deployment MUST implement these controls.

See [docs/PRODUCTION.md](docs/PRODUCTION.md) for full implementation details.

### Mandatory Requirements

| Requirement | Implementation | Location |
|-------------|----------------|----------|
| **Rate Limiting** | Every AI endpoint MUST use `@upstash/ratelimit` | `src/lib/rate-limit.ts` |
| **Bot Protection** | All entry points MUST be wrapped in `arcjet` middleware | `src/middleware.ts` |
| **PII Redaction** | Use `guardrails.output.piiRedaction` before displaying AI responses | `src/lib/ai/guardrails.ts` |
| **Env Validation** | Never hardcode API keys; always use `process.env` with validation | `src/env.mjs` |
| **Input Sanitization** | All user input MUST pass through `guardrails.input.sanitize` | `src/lib/ai/guardrails.ts` |

### Environment Validation

```typescript
// src/env.mjs
import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

export const env = createEnv({
  server: {
    OPENAI_API_KEY: z.string().min(1),
    UPSTASH_REDIS_REST_URL: z.string().url(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
    ARCJET_KEY: z.string().min(1),
    CHROMA_URL: z.string().url(),
  },
  client: {},
  runtimeEnv: {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    ARCJET_KEY: process.env.ARCJET_KEY,
    CHROMA_URL: process.env.CHROMA_URL,
  }
});
```

---

## Scaling & Caching

> Works with Upsun (primary), Kubernetes, or any container platform.

### Caching Strategy

| Data Type | Strategy | TTL | Provider |
|-----------|----------|-----|----------|
| Embeddings | Redis | 24h | Upsun hosted Redis-like (Valkey) |
| RAG results | LRU | 1h | In-memory |
| Form schemas | ISR | 1h | CDN (Fastly/Upsun) |
| User sessions | Redis | 30m | Upsun hosted Redis-like (Valkey) |
| AI responses | No cache | - | - |

### Architecture (Upsun / Kubernetes)

```
┌─────────────────────────────────────────────────────────────┐
│                      Edge Layer                             │
│  Fastly CDN (Upsun) / Ingress → Rate Limit → Bot Detection  │
└─────────────────────┬───────────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────────┐
│                      Cache Layer                            │
│  Redis (Upstash or Upsun Redis service)                     │
└─────────────────────┬───────────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────────┐
│                      Application Layer                      │
│  Next.js Containers → Connection Pooling                    │
└─────────────────────┬───────────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────────┐
│                      Data Layer                             │
│  ChromaDB (Upsun service / K8s StatefulSet)                 │
└─────────────────────────────────────────────────────────────┘
```

---

## Local Development & Deployment Parity

> Ensure local setups translate cleanly to Upsun cloud deployments. AI agents must follow these rules.

### Use Docker Compose for Services

```bash
docker compose up -d          # Start ChromaDB, Valkey, etc.
pnpm run dev                  # Run Next.js locally
```

| Do | Don't |
|----|-------|
| Containerize services (ChromaDB, Valkey) | Install via Homebrew/apt |
| Use environment variables for connections | Hardcode `localhost` in code |
| Pin service versions to match production | Use `latest` tags |

### Use CLI Commands — Avoid Generating Config Files

AI agents SHOULD use CLI tools to create/modify configuration files. Manual generation causes missing fields, version drift, and deployment failures.

---

## Licensing Philosophy

This project uses permissive open-source licenses for commercial compatibility.

| Status | Licenses |
|--------|----------|
| ✅ **Allowed** | MIT, Apache 2.0, BSD-3-Clause, ISC, Unlicense |
| ⚠️ **Exceptions** | LGPL (linking only), GPL (dev-only tools) |
| ❌ **Prohibited** | GPL (runtime), AGPL, SSPL, Commons Clause, BSL |

### Exception Guidelines

Copyleft licenses are permitted **only** when:
- **Dev dependencies**: Build tools, linters, formatters (not bundled in output)
- **CLI tools**: Separate utilities not linked to application code
- **LGPL**: Dynamic linking only (no static bundling)

Any exception requires approval and must be documented in `LICENSE-EXCEPTIONS.md`.

> **Before adding dependencies**: Run `pnpm licenses list` to verify compliance.

---

## Documentation

| Document | Purpose |
|----------|---------|
| [docs/PRD.md](docs/PRD.md) | Product requirements |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Technical architecture |
| [docs/STACK.md](docs/STACK.md) | Tech stack details |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md) | Code style guide |
| [docs/API.md](docs/API.md) | API design & tools |
| [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) | A11y requirements |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Deployment requirements |
| [docs/PRODUCTION.md](docs/PRODUCTION.md) | Production hardening guide |
| [docs/LICENSE-EXCEPTIONS.md](docs/LICENSE-EXCEPTIONS.md) | License exceptions |
| [.planning/ROADMAP.md](.planning/ROADMAP.md) | Development milestones & timeline |
| [.planning/STATE.md](.planning/STATE.md) | Current focus & decisions |
| [.cursor/rules/](.cursor/rules/) | AI agent coding conventions |
