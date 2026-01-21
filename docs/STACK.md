# Tech Stack

> Source of truth: [CLAUDE.md](../CLAUDE.md) sections "Quick Reference", "Optional Enhancements"

---

## Core Technologies

| Category | Technology | Version | Purpose |
|----------|------------|---------|---------|
| Framework | Next.js | 16 | React framework with App Router |
| Language | TypeScript | Latest | Type safety |
| Styling | Tailwind CSS | 3.x | Utility-first CSS |
| Components | shadcn/ui | Latest | Accessible component primitives |
| Package Manager | pnpm | Latest | Fast, disk-efficient |

---

## Frontend Stack

### Next.js 16

- App Router for file-based routing
- Server Components for performance
- ISR (Incremental Static Regeneration) for caching
- Edge middleware for bot protection

### React

- React Hook Form for form state management
- Prevents unnecessary re-renders
- Excellent TypeScript integration

### Tailwind CSS

- Utility-first approach
- No inline styles allowed
- Custom design tokens via config

### shadcn/ui

- Accessible by default
- Copy-paste components (not a dependency)
- Built on Radix UI primitives

---

## AI Stack

| Technology | Purpose | Documentation |
|------------|---------|---------------|
| Vercel AI SDK v6 | Streaming, tool execution, provider abstraction | [ai.vercel.sh](https://ai.vercel.sh) |
| ChromaDB | Vector database for RAG | [chromadb.dev](https://www.trychroma.com/) |
| LiveKit | Voice interactions | [livekit.io](https://livekit.io) |

### Vercel AI SDK v6

- Unified API for multiple LLM providers
- Streaming responses
- Tool/function calling support
- Structured output generation

### ChromaDB

- Self-hostable vector database
- Python-based (runs as separate service)
- Document ingestion pipeline
- Semantic search for RAG

### LiveKit

- Real-time voice pipelines
- LLM voice integration
- Toggle-able feature in UI

---

## Form Handling

### Zod v4

- Schema-first validation
- TypeScript type inference
- `.meta()` for AI metadata

```typescript
const schema = z.object({
  email: z.email().meta({
    inputType: 'email',
    aiHint: 'Validate format'
  })
});
```

### React Hook Form

- Minimal re-renders
- Excellent performance
- Built-in validation integration

---

## Error Handling

### Effect Library

- Typed error handling
- Explicit failure modes
- Dependency injection
- Service/Layer architecture

```typescript
import { Effect, pipe } from 'effect';

const result = pipe(
  fetchData(),
  Effect.mapError(handleError),
  Effect.runPromise
);
```

---

## Internationalization

### next-intl

- Built for Next.js App Router
- Server and client components
- Message extraction
- Locale-based routing via `[locale]/`

---

## Security Tools

| Tool | Purpose | Location |
|------|---------|----------|
| Arcjet | Bot protection | `src/middleware.ts` |
| @upstash/ratelimit | Rate limiting | `src/lib/rate-limit.ts` |
| @t3-oss/env-nextjs | Env validation | `src/env.mjs` |

---

## Caching Infrastructure

| Provider | Technology | Use Case |
|----------|------------|----------|
| Upsun | Valkey (Redis-like) | Sessions, embeddings |
| Next.js | ISR | Form schemas |
| In-memory | LRU cache | RAG results |

---

## Testing

| Tool | Type | Command |
|------|------|---------|
| Vitest | Unit tests | `pnpm run test` |
| @testing-library/react | Component tests | `pnpm run test` |
| Playwright | E2E tests | `pnpm run test:e2e` |
| axe-core | Accessibility | `pnpm run test:a11y` |

---

## Optional Enhancements

> For detailed patterns, see `.claude/skills/optional-integrations/SKILL.md`

These are recommended for specific scenarios but not required for basic functionality.

### Observability (Production)

```bash
pnpm i @opentelemetry/api @vercel/otel
```

Use `@vercel/otel` for OpenTelemetry instrumentation when deploying to production.

### Durable Workflows

[Workflow DevKit](https://useworkflow.dev/) for multi-step processes:
- Automatic retries and state persistence
- Sleep/suspend without consuming resources
- Step-by-step observability

```typescript
export async function formSubmissionWorkflow(formId: string) {
  "use workflow";
  
  const data = await validateForm(formId);
  const analysis = await runAIAnalysis(data);
  await sleep("1 hour");
  await finalizeSubmission(formId, analysis);
}
```

### Authentication

[Better Auth](https://www.better-auth.com/) for:
- Fine-grained auth control
- Multi-tenant access
- Custom session handling

```bash
pnpm i better-auth
```

---

## Deployment Platforms

> For infrastructure patterns, see `.claude/skills/deployment/SKILL.md`

| Platform | Status | Use Case |
|----------|--------|----------|
| Upsun | Primary | Full-stack with ChromaDB |
| Kubernetes | Supported | Enterprise deployments |

See [DEPLOYMENT.md](./DEPLOYMENT.md) for configuration details.
