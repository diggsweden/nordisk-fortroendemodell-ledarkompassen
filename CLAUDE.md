<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

# FormSurf — agent assistant guide

> Internal agent-assistant guidance.

> An application for building AI-assisted forms with real-time guidance and intelligent dynamic analysis via structured output generation.

## Quick Reference

| Category            | Details                                                                                 |
| ------------------- | --------------------------------------------------------------------------------------- |
| **Stack**           | Next.js 16, TypeScript, Tailwind, shadcn/ui                                             |
| **AI**              | Vercel AI SDK v7, Mistral EU endpoint (LLM + embeddings), ChromaDB (RAG)                |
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

Forms without analysis simply omit `analysisConfiguration`. New forms implement their own `analyze()` function using shared services and declare the report's Zod schema as `analysisConfiguration.reportSchema`, which the dev report preview uses to validate fixtures before rendering.

### Effect Service Architecture

All server-side logic uses Effect for typed errors, dependency injection, and composition. Key services:

| Service | Purpose |
|---------|---------|
| `RetrievalService` | Budget-packed multi-query research (RRF + diversity floor), legacy search, document browsing |
| `GenerationService` | Structured output generation with retry |
| `CitationService` | Inline `[§N]` citation validation and source collection |
| `FormKnowledgeService` | ChromaDB operations, contextual chunking, ingestion |
| `AIService` | Chat streaming, tool execution, context assembly |
| `GuardrailsService` | Injection pattern detection, Mistral moderation |
| `ConversationService` | Message persistence, merging, truncation |
| `ContextBudgetService` | Token budget management across messages and RAG |
| `AnalysisStorageService` | Report persistence in Valkey with TTL |
| `FormService` | Form registry, prompt building |

Services compose via `AppLayer` in `lib/effect/services/index.ts`. Run programs only through `runEffect` (request entry points, `lib/effect/runtime.ts`) or `runWithServices` (plain callbacks such as AI SDK tools, `lib/effect/request-span.ts`); both parent the work on the active OTel span. `appRuntime` is deliberately not exported.

### Learning more about Effect

This repository uses the Effect Typescript library (v4).

Before writing any Effect code, first read `formsurf/node_modules/effect/AGENTS.md` **completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the guide doesn't cover, search through the source code in `formsurf/node_modules/effect/src`.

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

### Debugging with traces

The app exports OpenTelemetry traces (no metrics) to Jaeger. AI SDK model calls and Effect spans share one trace, and JSON log lines carry `trace_id`.

- **Local:** Jaeger UI at http://localhost:16686 (`docker compose up -d`)
- **Production / preview:** no public route. Tunnel in with `upsun tunnel:single -e <environment> --app frontend --relationship jaeger --port 30000`, then use the UI at http://127.0.0.1:30000, the HTTP API at `/api/v3` (the v1 `/api/traces` is gone), or Jaeger's MCP server at `/api/ai/mcp/`. Logs: `upsun log --app frontend app`, grep for the trace ID. Recipes and what SQL search Badger supports: [docs/deploy/tracing.md](docs/deploy/tracing.md).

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
- Import JSX (`.tsx`) modules from the form registry graph (`forms/index.ts`, `forms/*/form.ts` and anything they pull in) — CLI scripts run that graph under node's native type stripping, which erases types but cannot transform JSX. Report renderers live in `forms/report-renderers.ts`, resolved by form id at the render site
- Import JSON without `with { type: "json" }` — node requires the attribute even where tsc's `resolveJsonModule` does not
- Add dark mode / `dark:` Tailwind classes — dark theme is intentionally removed until the design system provides dark mode colors
- Use non-European AI providers for embeddings/reranking (Mistral only, no Cohere/Jina/OpenAI)
- Claim UI or runtime behavior works without driving it in a real browser — after editing app code, verify with the `next-dev-loop` skill (`agent-browser` + `/_next/mcp`); type-check and tests alone are not evidence

---

## Licensing

| Status     | Licenses                                                    |
| ---------- | ----------------------------------------------------------- |
| Allowed    | MIT, Apache 2.0, BSD-3-Clause, ISC, Unlicense               |
| Dev-only   | GPL, LGPL, MPL-2.0 as *unmodified* devDependencies          |
| Exceptions | LGPL at runtime (dynamic linking only), MPL-2.0 at runtime  |
| Prohibited | GPL (runtime), AGPL, SSPL, Commons Clause, BSL              |

> Run `pnpm licenses list` before adding dependencies.

---

## Skills Reference

Detailed implementation patterns are in `.claude/skills/`:

| Skill          | When to Use                                          |
| -------------- | ---------------------------------------------------- |
| `deployment`   | Docker, Upsun, caching, infrastructure               |
| `next-dev-loop`| Verify Next.js runtime behavior after editing app code (pairs with the `next-devtools` MCP) |

---

## Documentation

| Document                                                     | Purpose                     |
| ------------------------------------------------------------ | --------------------------- |
| [docs/PRD.md](docs/PRD.md)                                   | Product requirements        |
| [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)               | Accessibility standards     |
| [docs/LICENSE-EXCEPTIONS.md](docs/LICENSE-EXCEPTIONS.md)      | License policy              |
