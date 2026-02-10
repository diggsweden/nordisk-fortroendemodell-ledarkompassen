# AI-Assisted Forms Framework

> An application for building AI-assisted forms with real-time guidance, voice interactions, and intelligent dynamic analysis via structured output generation.

## Quick Reference

| Category            | Details                                                                                 |
| ------------------- | --------------------------------------------------------------------------------------- |
| **Stack**           | Next.js 16, TypeScript, Tailwind, shadcn/ui                                             |
| **AI**              | Vercel AI SDK v6, ChromaDB (RAG), LiveKit (voice)                                       |
| **Forms**           | Zod v4 + React Hook Form                                                                |
| **Error Handling**  | Effect library (server-side), React patterns + Server Actions (client)                  |
| **i18n**            | next-intl                                                                               |
| **Package Manager** | pnpm (preferred)                                                                        |
| **Testing**         | Vitest + @testing-library/react (unit), Playwright (e2e)                                |
| **Security**        | Arcjet (bot protection), Upstash (rate limiting), `@t3-oss/env-nextjs` (env validation) |
| **Caching**         | Upsun hosted Redis-like (Valkey), Next.js ISR, LRU                                      |
| **Deploy**          | Upsun (primary), Kubernetes (supported)                                                 |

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
├── forms/                 # Form definitions
├── app/
│   ├── api/chat/          # AI chat endpoint
│   │   ├── route.ts       # Streaming chat handler
│   │   └── tools.ts       # AI tool definitions
│   └── [locale]/          # i18n routes
├── components/
│   ├── ui/                # shadcn components
│   └── inputs/            # AI-interactable inputs
│       └── wrapper/       # Input wrapper components
├── hooks/                 # Form field hooks (useFieldState, useFieldHandlers, useClientTools)
├── lib/
│   ├── effect/            # Effect error handling for server-side (see .claude/skills/effect-patterns/SKILL.md)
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

## Core Types

```typescript
type Form = {
  schema: ZodObject;
  name: string; // Human readable name for page metadata
  id: string; // Used for matching an incoming request
  aiConfiguration: AIConfiguration;
};

type AIConfiguration = {
  tools?: AIToolConfiguration[];
  systemPrompt: string;
};

// Attached to Zod fields via .register() for rendering configuration
type FieldMeta = {
  inputType:
    | "text"
    | "email"
    | "password"
    | "tel"
    | "url"
    | "number"
    | "textarea"
    | "select"
    | "radio"
    | "checkbox"
    | "checkbox-group";
  labelKey: string; // i18n translation key
  descriptionKey?: string; // Optional description key
  placeholderKey?: string; // Optional placeholder key
  options?: SelectOption[]; // Required for select, radio, checkbox-group
  dependencies?: string[]; // Field names this field depends on
  condition?: FieldCondition; // Conditional visibility
  aiHint?: string; // Hint for AI assistant
  // Layout options
  gridColumn?: "full" | "half" | "start" | "end"; // Form grid positioning
  sectionKey?: string; // Section header translation key
  optionsColumns?: 1 | 2 | 3; // Multi-column options (radio/checkbox-group)
};

// Shared value type for all form fields
type FieldValue = string | string[] | boolean | number;
```

---

## Main Deliverables

### AI Chat with Form Integration

The core application is an AI agent that interacts with forms via tool calls:

- **editField** — Suggest edits to form fields based on user input
- **highlightField** — Highlight fields for visual aid
- **searchKnowledge** — Query external knowledge base (ChromaDB RAG)
- **navigateForm** — Traverse multi-step forms programmatically

### Voice Mode

LiveKit integration for LLM voice pipelines, toggled in the UI.

### Zod-Rendered Forms

Forms are defined as Zod v4 schemas with `ZodFieldMeta` attached via `.meta()`. Runtime AI state (highlights, suggestions) is managed by hooks.

### Analysis Page

Structured output generation for form analysis reports.

### Context Management

The system manages context at multiple levels:

| Layer          | Source                            | Updates                |
| -------------- | --------------------------------- | ---------------------- |
| Form Schema    | Zod definition with `.meta()`     | Static (per form type) |
| Field State    | React Hook Form values + AI state | Real-time              |
| Conversation   | Chat history with AI              | Per message            |
| Knowledge Base | ChromaDB RAG retrieval            | Per query              |

---

## Do NOT

- Use `jsonwebtoken` (CommonJS issues) — use `jose` instead
- Test external library internals
- Ignore TypeScript errors with `@ts-ignore`
- Create only an index.ts(x) in a subdirectory, use named files
- Create barrel exports (index.ts files that re-export from other files) — hurts tree-shaking and bundling
- Re-export types/functions from local files for "convenience" — import from the source
- Use accessibility attributes when a native HTML element exists for the role
- Skip accessibility attributes on interactive elements
- Use inline styles — use Tailwind classes
- Store AI field state in form-level or provider-level state (causes re-renders)
- Bypass `useFieldState` hook for input components
- Use `useState` in `FieldHandlersProvider` (must be ref-based)
- Use comments like "SERVER-SIDE USE ONLY" to protect server modules — use `import "server-only"` instead (enforced at build time)
- Add dark mode / `dark:` Tailwind classes — dark theme is intentionally removed until the design system provides dark mode colors

---

## Licensing

| Status     | Licenses                                       |
| ---------- | ---------------------------------------------- |
| Allowed    | MIT, Apache 2.0, BSD-3-Clause, ISC, Unlicense  |
| Exceptions | LGPL (linking only), GPL (dev-only tools)      |
| Prohibited | GPL (runtime), AGPL, SSPL, Commons Clause, BSL |

> Run `pnpm licenses list` before adding dependencies.

---

## Skills Reference

Detailed implementation patterns are in `.claude/skills/`:

| Skill                         | When to Use                                          |
| ----------------------------- | ---------------------------------------------------- |
| `effect-patterns`             | Server-side error handling, services, Effect library |
| `deployment`                  | Docker, Upsun, caching, infrastructure               |
| `vercel-react-best-practices` | React/Next.js performance optimization               |
| `web-design-guidelines`       | UI review, accessibility audits, design compliance   |

---

## Documentation

| Document                                       | Purpose                     |
| ---------------------------------------------- | --------------------------- |
| [docs/PRD.md](docs/PRD.md)                     | Product requirements        |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)   | Technical architecture      |
| [docs/STACK.md](docs/STACK.md)                 | Tech stack details          |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md)     | Code style guide            |
| [docs/API.md](docs/API.md)                     | API design & tools          |
| [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) | A11y requirements           |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)       | Deployment requirements     |
| [docs/PRODUCTION.md](docs/PRODUCTION.md)       | Production hardening guide  |
| [.cursor/rules/](.cursor/rules/)               | AI agent coding conventions |
