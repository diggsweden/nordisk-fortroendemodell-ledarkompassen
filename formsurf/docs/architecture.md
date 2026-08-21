# FormSurf — application architecture

This document is the orientation for contributors working inside
`formsurf/`. It covers the App Router layout, how Effect services are
organised, how forms plug in, the chat / RAG flow, component
conventions, and the build / config files. The system-wide view (every
service in the monorepo, deployment topology) lives in
[`../../docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md).

## App Router structure

Routes live under `formsurf/src/app/`:

```text
src/app/
├── [locale]/             # next-intl locale segment (sv, en, da, no, is, fi)
│   ├── layout.tsx        # Locale-aware root layout
│   ├── page.tsx          # Home page (form picker)
│   ├── about/            # About page
│   ├── form/             # Form filling experience
│   └── results/          # Analysis report viewer
├── actions/              # Server Actions (e.g. LiveKit token generation)
├── api/                  # Route handlers
│   ├── chat/route.ts     # Streaming chat endpoint
│   └── results/          # Analysis report APIs
└── globals.css
```

Locale matching, default redirection, and `Link` rewrites are configured
in `src/i18n/routing.ts` and applied via `next-intl`'s middleware
inside [`src/proxy.ts`](../src/proxy.ts) (Next.js 16 renamed
`middleware` to `proxy`).

## Effect service architecture

All server-side business logic uses Effect for typed errors, dependency
injection, and composition. Services live in
`src/lib/effect/services/` and are composed through `AppLayer` in
[`services/index.ts`](../src/lib/effect/services/index.ts). The
`appRuntime` in `src/lib/effect/runtime.ts` is the singleton runtime
that route handlers use to execute Effects.

The current service inventory (see `CLAUDE.md` for the canonical
description):

| Service                  | Purpose                                                   |
| ------------------------ | --------------------------------------------------------- |
| `AIService`              | Chat streaming, tool execution, context assembly          |
| `AIProvider`             | Abstraction over Mistral / OpenAI providers               |
| `RetrievalService`       | Coverage-aware Chroma search with Mistral rerank          |
| `GenerationService`      | Structured output generation with retry                   |
| `CitationService`        | `[§N]` citation validation and source collection          |
| `FormKnowledgeService`   | ChromaDB ingestion + retrieval, contextual chunking       |
| `FormService`            | Form registry, prompt building, locale validation         |
| `ConversationService`    | Message persistence, merging, truncation                  |
| `ContextBudgetService`   | Token budget across messages and RAG hits                 |
| `GuardrailsService`      | Injection pattern detection + Mistral moderation          |
| `AnalysisStorageService` | Report persistence in Valkey with TTL                     |
| `FileStorageService`     | Local / Upsun-backed upload storage                       |
| `AttachmentHydrationService` | Loads attachment bytes for AI calls                   |

Each service uses `Effect.Service()` with declared `dependencies`, so
most wiring is automatic. `AppLayer` only stitches together the
infrastructure layers (`StorageBackendLayer`, `AIProviderLayer`,
`AIProviderConfigLayer`, `ChromaProvider`) at the composition root —
this is the seam tests use to swap in fakes.

Patterns and conventions for writing new services live in
[`.claude/skills/effect-ts/SKILL.md`](../../.claude/skills/effect-ts/SKILL.md).
The high-level rules (typed errors, no `import "barrel"` files, server
modules guarded by `import "server-only"`) are summarised in
[`CLAUDE.md`](../../CLAUDE.md).

## Forms domain

Forms live in `formsurf/src/forms/`. Each form is a self-contained
module with its own schema, AI configuration, optional analysis
pipeline, and colocated translations. The registry is in
[`forms/index.ts`](../src/forms/index.ts):

```text
src/forms/
├── index.ts              # Registry, lookup helpers, locale resolution
├── types.ts              # Form / FormDefinition / defineForm()
├── slugs.ts              # Localised URL slug helpers
└── ai-risk-assessment/   # The reference form
    ├── form.ts           # defineForm(...) entry point
    ├── schema.ts         # Zod schema with .register(formRegistry, ...)
    ├── analyze.ts        # Effect-based analysis pipeline
    ├── section-prompts.ts / section-schemas.ts
    ├── renderers.ts       # defineReportRenderers(...) — the JSX pair
    ├── report-component.tsx / report-pdf.tsx
    └── messages/         # Per-locale translation JSON
```

A new form ships as another directory under `src/forms/` plus an entry
in the `formRegistry` Map (`src/forms/index.ts`) and, if it has a report,
one in the renderer registry (`src/forms/report-renderers.ts`). Forms
without a structured analysis report simply omit `analysisConfiguration`.

### Why renderers live outside `form.ts`

The form registry must stay free of JSX. CLI scripts (`pnpm ingest`) run
the form graph under node's native type stripping, which erases types but
cannot transform JSX — a single `.tsx` import reachable from
`forms/index.ts` breaks ingestion with `ERR_UNKNOWN_FILE_EXTENSION`. So
`form.ts` carries only `analysisConfiguration.analyze`, and each form's
`renderers.ts` pairs its `ReportComponent` with its `ReportPDF`:

```typescript
// src/forms/<id>/renderers.ts
export const myFormRenderers = defineReportRenderers<MyAnalysisReport>({
  ReportComponent: MyReport,
  ReportPDF: MyReportPDF,
});
```

`defineReportRenderers<TReport>()` is where the compile-time check lives:
both the component's props and the PDF template's props must match the
form's report type (`report-schema.ts`), then `TReport` is erased so the
pair is storable in the registry. Render sites — the results page and the
PDF routes — look the pair up with `getReportRenderers(formId)`; nothing
else imports it.

For the same reason JSON imports carry `with { type: "json" }` throughout
`src/`: node requires the attribute even where tsc's `resolveJsonModule`
does not. Resolution differences that node *can't* be expected to know
(extensionless specifiers, directory indexes, the `@/*` alias) are handled
by the sync hooks in `scripts/cli-hooks.mjs`.

Field-level metadata uses Zod's registry API — **not** `.meta()`:

```typescript
z.string().register(formRegistry, {
  inputType: "text",
  labelKey: "fields.name.label",
  aiHint: "Full legal name",
  gridColumn: "half",
  sectionKey: "sections.general",
});
```

The metadata drives field rendering (`gridColumn`, `optionsColumns`,
`sectionKey`) and AI behaviour (`aiHint`). See `CLAUDE.md`'s
"Zod Schema Registration" entry for the full set of options.

## Chat & RAG flow

The chat endpoint is `formsurf/src/app/api/chat/route.ts`. It accepts a
`UIMessage`-formatted request from the AI SDK client (or the voice
agent) and streams a response back as NDJSON.

```mermaid
sequenceDiagram
    autonumber
    participant Client as Browser / voice agent
    participant Route as /api/chat (route.ts)
    participant Guard as GuardrailsService
    participant AI as AIService
    participant Retrieval as RetrievalService
    participant Chroma as ChromaDB
    participant LLM as Mistral / OpenAI

    Client->>Route: POST UIMessage + formId + fieldState + locale
    Route->>Route: parseRequestBody (Zod) + safeValidateUIMessages
    Route->>Guard: scan for prompt injection / moderation
    Route->>AI: stream(messages, formId, fieldState, locale)
    AI->>Retrieval: searchKnowledge tool calls (server-side)
    Retrieval->>Chroma: vector search + Mistral rerank
    Chroma-->>Retrieval: top-k chunks
    Retrieval-->>AI: ranked sources
    AI->>LLM: streamText with tools + system prompt
    LLM-->>AI: text deltas + tool calls
    AI-->>Route: UIMessageStream
    Route-->>Client: NDJSON stream (text + tool deltas)
```

Four tools are exposed through `ToolRegistry`
(`src/lib/effect/services/ToolRegistry.ts`):

| Tool               | Execution      | Purpose                                  |
| ------------------ | -------------- | ---------------------------------------- |
| `editFields`       | Client (batch) | Suggest values for one or more fields    |
| `highlightFields`  | Client (batch) | Highlight fields visually                |
| `searchKnowledge`  | Server         | Query the form's ChromaDB collection     |
| `navigateForm`     | Client         | Navigate multi-step forms                |

Client-side tools are dispatched by `ChatProvider.onToolCall()` via
`getClientToolExecutor()` from `src/lib/ai/tools/clientRegistry.tsx`.

The analysis pipeline (used by the AI Risk Assessment form) is a
separate Effect program — `formsurf/src/forms/ai-risk-assessment/analyze.ts`.
It runs in three phases (retrieval + planning, parallel section
generation, executive summary synthesis) and persists its output via
`AnalysisStorageService`.

## Voice integration (at-a-glance)

Voice mode is implemented by the `livekit-service` worker in the sibling
workspace. From the formsurf side, voice mode hooks into:

- `src/lib/livekit/actions.ts` — Server Action that mints LiveKit
  access tokens with participant metadata (form ID, locale, available
  fields).
- `src/components/livekit/` — `LiveKitProvider`, `VoiceSession`.
- `src/hooks/use-livekit-tools.tsx` — RPC handlers for `editField`,
  `highlightField`, `navigateForm`, `getFormContext`.
- `src/hooks/use-livekit-message-sync.ts` — sync voice transcriptions
  into the AI SDK chat state (messages prefixed with `livekit-`).

The voice agent itself proxies every LLM call back to `/api/chat`, so
voice and text mode share the same prompts, tools, and guardrails. For
the full message format and tool-result loop, see
[`../../docs/VOICE-INTEGRATION.md`](../../docs/VOICE-INTEGRATION.md).

## Component conventions

UI components live under `src/components/`:

```text
src/components/
├── ui/                # shadcn/ui primitives (Button, Dialog, …)
├── ai-elements/       # AI SDK UI (tool result chrome, loading states)
├── agents-ui/         # LiveKit Agents UI (audio visualiser, controls)
├── chat/              # Chat drawer, provider, widget
├── fields/            # AI-aware form field wrappers
│   └── shared/        # FieldWrapper (variants: stacked | inline | fieldset)
├── form/              # Form rendering shell (sections, navigation)
├── home/              # Home page hero + cards
├── livekit/           # Voice session + provider
├── feedback/          # Toasts, inline error UI
├── analytics/         # Optional Matomo wrapper (env-gated)
└── navigation/        # Header, locale switcher, breadcrumbs
```

Conventions:

- Prefer **named files** under `src/components/<domain>/` over
  `index.ts` re-exports. No barrel files anywhere.
- Use shadcn/ui primitives from `src/components/ui/` directly. They are
  generated, locally owned, and patched in-tree when needed.
- Field components must use `useFieldState(fieldId)` so AI suggestions
  and highlights stay isolated from the surrounding form state. Storing
  AI state at form-level causes wholesale re-renders.
- Generate consistent ARIA IDs with `useFieldIds(fieldId)`. Follow the
  rules in [`../../docs/ACCESSIBILITY.md`](../../docs/ACCESSIBILITY.md).
- No `dark:` Tailwind classes — the design system does not yet provide a
  dark-mode token palette.

## Build / config files

| File                                    | Purpose                                        |
| --------------------------------------- | ---------------------------------------------- |
| [`next.config.ts`](../next.config.ts)   | Next.js config (intl plugin, body-size limits) |
| [`biome.json`](../biome.json)           | Lint + format (Biome 2)                        |
| [`vitest.config.ts`](../vitest.config.ts) | Tier 1 unit tests, happy-dom, aliases        |
| [`vitest.integration.config.ts`](../vitest.integration.config.ts) | Tier 2 integration tests (real Chroma + Valkey) |
| [`playwright.config.ts`](../playwright.config.ts) | Tier 3 e2e tests                       |
| [`tsconfig.json`](../tsconfig.json)     | TypeScript config (paths: `@/*` → `src/*`)     |

The project uses **Biome** for linting and formatting; there is no
ESLint config. Run `pnpm lint` (write mode) or `pnpm lint:check` for
CI-style checks.

## Where to look first

- New API endpoint? → `src/app/api/`, with services injected via
  `appRuntime.runPromise(program.pipe(Effect.provide(AppLayer)))`.
- New form? → `src/forms/<form-id>/` plus an entry in
  `src/forms/index.ts`.
- New AI tool? → `src/lib/ai/tools/<tool>/` for the schema/executor,
  registered through `ToolRegistry`.
- New Effect service? → `src/lib/effect/services/<Service>.ts`, declare
  `dependencies`, then merge into `AppLayer`.
- New shared UI primitive? → `src/components/<domain>/`. Add to
  `src/components/ui/` only if it is a shadcn-style primitive.
