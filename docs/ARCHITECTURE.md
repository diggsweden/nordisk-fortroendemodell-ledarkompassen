# Technical Architecture

> Source of truth: [CLAUDE.md](../CLAUDE.md) sections "Architecture Overview", "Project Structure", "Context Management", "Scaling & Caching"

---

## System Overview

The AI-Assisted Forms Framework uses a three-layer architecture that separates concerns between UI rendering, API handling, and AI processing.

```mermaid
flowchart TB
    subgraph client [Client Layer]
        UI[React UI]
        RHF[React Hook Form]
        AIW[AI-Wrapped Inputs]
        UI --> RHF --> AIW
    end

    subgraph api [API Layer]
        Route["/api/chat/route.ts"]
        Tools["tools.ts"]
        Prompt["prompt.ts"]
        Route --> Tools
        Route --> Prompt
    end

    subgraph ai [AI Layer]
        SDK[Vercel AI SDK v6]
        LLM[LLM Provider]
        RAG[ChromaDB RAG]
        SDK --> LLM
        LLM --> RAG
    end

    client -->|HTTP Stream| api
    api -->|FormContext| ai
    ai -->|Tool Calls| api
    api -->|State Updates| client
```

---

## Layer Responsibilities

### Client Layer

| Component | Location | Responsibility |
|-----------|----------|----------------|
| React UI | `src/app/[locale]/` | Page routing, layout, user interactions |
| React Hook Form | Components | Form state management, validation, prevents re-renders |
| AI-Wrapped Inputs | `src/components/inputs/` | Visual AI feedback, suggestions, highlighting |

### API Layer

| Component | Location | Responsibility |
|-----------|----------|----------------|
| Route Handler | `src/app/api/chat/route.ts` | Streaming chat endpoint, request handling |
| Tools | `src/app/api/chat/tools.ts` | AI tool definitions (editField, highlightField, etc.) |
| Prompts | `src/app/api/chat/prompt.ts` | System prompts, FormContext construction |

### AI Layer

| Component | Technology | Responsibility |
|-----------|------------|----------------|
| AI SDK | Vercel AI SDK v6 | Streaming, tool execution, provider abstraction |
| LLM | Configurable | Response generation, reasoning |
| RAG | ChromaDB | Document embeddings, knowledge retrieval |

---

## Project Structure

> **Note**: This is a monorepo. For deployment structure, see [DEPLOYMENT.md](./DEPLOYMENT.md). The `src/` structure below exists within the `frontend/` directory.

```
src/
├── forms/                 # Form definitions
├── app/
│   ├── api/chat/          # AI chat endpoint
│   │   ├── route.ts       # Streaming chat handler
│   │   ├── tools.ts       # AI tool definitions
│   │   └── prompt.ts      # System prompts
│   └── [locale]/          # i18n routes
├── components/
│   ├── ui/                # shadcn components
│   └── inputs/            # AI-interactable inputs
│       └── wrapper/       # Input wrapper components
├── hooks/                 # Form field hooks (useFieldState, useFieldHandlers, useClientTools)
├── lib/
│   ├── schemas/           # Zod v4 form schemas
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

## Context Management

The system manages context at multiple levels to provide the AI with relevant information.

### Context Layers

| Layer | Source | Updates |
|-------|--------|---------|
| Form Schema | Zod definition with `.meta()` | Static (per form type) |
| Field State | React Hook Form values | Real-time (on change) |
| Current Step | Multi-step form navigation | On step change |
| Conversation | Chat history with AI | Per message |
| Knowledge Base | ChromaDB RAG retrieval | Per query (relevant chunks) |

### FormContext Interface

```typescript
interface FormContext {
  schema: ZodSchemaWithMeta;     // Full form definition
  currentState: FormState;       // Current field states
  currentStep?: number;          // Active step (multi-step forms)
  focusedField?: string;         // Currently focused field
  validationErrors: FieldErrors; // Active validation errors
}
```

### Context Window Strategy

For large forms, prioritize context in this order:

1. Currently focused field + its dependencies
2. Fields with validation errors
3. Current step fields (multi-step forms)
4. Recently modified fields
5. Full form (if context allows)

---

## Production Architecture

```mermaid
flowchart TB
    subgraph edge [Edge Layer]
        CDN[Fastly CDN / Upsun]
        RL[Rate Limiting]
        Bot[Bot Detection]
        CDN --> RL --> Bot
    end

    subgraph cache [Cache Layer]
        Redis[Redis / Valkey]
    end

    subgraph app [Application Layer]
        Next[Next.js Containers]
        Pool[Connection Pooling]
        Next --> Pool
    end

    subgraph data [Data Layer]
        Chroma[ChromaDB]
    end

    edge --> cache
    cache --> app
    app --> data
```

### Caching Strategy

| Data Type | Strategy | TTL | Provider |
|-----------|----------|-----|----------|
| Embeddings | Redis | 24h | Valkey (Upsun) |
| RAG results | LRU | 1h | In-memory |
| Form schemas | ISR | 1h | CDN |
| User sessions | Redis | 30m | Valkey (Upsun) |
| AI responses | No cache | - | - |

---

## Data Flow

```mermaid
sequenceDiagram
    participant User
    participant Form as AI-Wrapped Input
    participant API as /api/chat
    participant AI as Vercel AI SDK
    participant RAG as ChromaDB

    User->>Form: Types in field / asks question
    Form->>API: POST with FormContext
    API->>AI: Stream request with context
    AI->>RAG: searchKnowledge (if needed)
    RAG-->>AI: Relevant chunks
    AI-->>API: Tool call (editField/highlightField)
    API-->>Form: State update
    Form-->>User: Visual feedback (highlight, suggestion)
```

---

## Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| Three-layer separation | Clear boundaries, testable, maintainable |
| React Hook Form | Prevents re-renders, excellent performance |
| Streaming responses | Low latency, progressive feedback |
| ChromaDB for RAG | Self-hostable, Python ecosystem compatibility |
| Effect for errors | Typed errors, explicit failure handling |
