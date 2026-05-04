# FormSurf — agent assistant guide

> For human contributors: read CONTRIBUTING.md first. This file is internal agent-assistant guidance.

> An application for building AI-assisted forms with real-time guidance, voice interactions, and intelligent dynamic analysis via structured output generation.

## Quick Reference

| Category            | Details                                                                                 |
| ------------------- | --------------------------------------------------------------------------------------- |
| **Stack**           | Next.js 16, TypeScript, Tailwind, shadcn/ui                                             |
| **AI**              | Vercel AI SDK v6, Mistral (LLM + embeddings + rerank), ChromaDB (RAG), LiveKit (voice)  |
| **Forms**           | Zod v4 + React Hook Form                                                                |
| **Error Handling**  | Effect library (server-side), React patterns + Server Actions (client)                  |
| **i18n**            | next-intl (sv, en, da, no, is, fi)                                                      |
| **Package Manager** | pnpm (preferred)                                                                        |
| **Testing**         | Vitest + @testing-library/react (unit), Vitest (integration, real ChromaDB + Valkey), Playwright (e2e) |
| **Security**        | rate-limiter-flexible + Valkey, GuardrailsService (injection detection + Mistral moderation) |
| **Caching**         | Valkey (Upsun-hosted, Redis-compatible), Next.js ISR                                    |
| **Deploy**          | Upsun (primary)                                                                         |

---

## Key Concepts

### Form-Owned Analysis Pipelines

Each form owns its analysis implementation via `analysisConfiguration.analyze()`. The AI Risk Assessment form uses a 3-phase dependency-aware pipeline:
- **Phase 0**: Parallel retrieval (ChromaDB) + compliance area planning
- **Phase 1**: Unbounded parallel generation — per-area compliance, risks, regulatory, roadmap sections
- **Phase 2**: Executive summary synthesized from actual Phase 1 results

Forms without analysis simply omit `analysisConfiguration`. New forms implement their own `analyze()` function using shared services.

### Effect Service Architecture

All server-side logic uses Effect for typed errors, dependency injection, and composition. Key services:

| Service | Purpose |
|---------|---------|
| `RetrievalService` | Coverage-aware search, Mistral rerank, document browsing |
| `GenerationService` | Structured output generation with retry |
| `CitationService` | Inline `[§N]` citation validation and source collection |
| `FormKnowledgeService` | ChromaDB operations, contextual chunking, ingestion |
| `AIService` | Chat streaming, tool execution, context assembly |
| `GuardrailsService` | Injection pattern detection, Mistral moderation |
| `ConversationService` | Message persistence, merging, truncation |
| `ContextBudgetService` | Token budget management across messages and RAG |
| `AnalysisStorageService` | Report persistence in Valkey with TTL |
| `FormService` | Form registry, prompt building |

Services compose via `AppLayer` in `lib/effect/services/index.ts`. See `.claude/skills/effect-ts/` for patterns.

### AI Chat Tools

The chat endpoint (`/api/chat/route.ts`) uses four tools, managed by `ToolRegistry`:

| Tool | Execution | Description |
|------|-----------|-------------|
| `editFields` | Client (batch) | Suggest values for form fields |
| `highlightFields` | Client (batch) | Highlight fields visually |
| `searchKnowledge` | Server | Query ChromaDB knowledge base |
| `navigateForm` | Client | Navigate multi-step forms |

Client-executed tools use `clientRegistry.tsx` with `getClientToolExecutor()`, invoked from `ChatProvider.onToolCall()`.

### Field Components

Form fields live in `components/fields/`:
- `wrapped-text.tsx`, `wrapped-select.tsx`, `wrapped-checkbox.tsx`, etc.
- Shared `FieldWrapper` component (`fields/shared/field-wrapper.tsx`) with variants: `stacked | inline | fieldset`
- Each field uses `useFieldState(fieldId)` for isolated AI state (highlights, suggestions)
- `useFieldIds(fieldId)` generates consistent IDs for aria attributes

### Zod Schema Registration

Fields use `.register(formRegistry, {...})` for rendering metadata — **not** `.meta()`:

```typescript
z.string().register(formRegistry, {
  inputType: "text",
  labelKey: "fields.name.label",
  aiHint: "Full legal name",
  gridColumn: "half",
  sectionKey: "sections.general",
});
```

Layout options: `gridColumn` (`full | half | start | end`), `optionsColumns` (`1 | 2 | 3`), `sectionKey` (groups fields under section headers).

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
- Use non-European AI providers for embeddings/reranking (Mistral only, no Cohere/Jina/OpenAI)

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
| `effect-ts`                   | Server-side error handling, services, Effect library |
| `deployment`                  | Docker, Upsun, caching, infrastructure               |
| `vercel-react-best-practices` | React/Next.js performance optimization               |
| `web-design-guidelines`       | UI review, accessibility audits, design compliance   |

---

## Documentation

| Document                                                     | Purpose                     |
| ------------------------------------------------------------ | --------------------------- |
| [docs/PRD.md](docs/PRD.md)                                   | Product requirements        |
| [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)               | Accessibility standards     |
| [docs/VOICE-INTEGRATION.md](docs/VOICE-INTEGRATION.md)       | LiveKit voice architecture  |
| [docs/LICENSE-EXCEPTIONS.md](docs/LICENSE-EXCEPTIONS.md)      | License policy              |
