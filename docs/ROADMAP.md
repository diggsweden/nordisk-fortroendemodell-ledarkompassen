# Project Roadmap

> Generated from docs/PRD.md on 2026-01-21
> Draft structure - to be refined through collaborative discussion

---

## M-001: Foundation & i18n Layer [status: complete] [docs: docs/ARCHITECTURE.md, docs/CONVENTIONS.md]

> Project foundation with i18n baked in from the start. Internationalization must be foundational, not retrofitted.

### Features
- [x] Project structure setup (Next.js 16, pnpm, TypeScript strict mode)
- [x] next-intl setup with `[locale]/` routing (NFR-I18N-01)
- [x] Message extraction and translation file structure
- [x] Translation keys in `.meta()` resolved at render time
- [x] Effect library setup for error handling (server-side only)
- [x] Base shadcn/ui component installation

---

## M-002: Schema Layer [status: complete] [depends: M-001] [docs: docs/CONVENTIONS.md]

> Zod v4 schemas with AI metadata, i18n-aware field definitions, and conditional field support.

### Features
- [x] Zod v4 integration with `.meta()` for field-level AI hints (FR-SCHEMA-01, FR-SCHEMA-02)
- [x] i18n-aware label/description handling in `ZodFieldMeta`
- [x] Form-level AI context/system prompt configuration (FR-SCHEMA-03)
- [x] TypeScript type generation from schemas (FR-SCHEMA-05)
- [x] Locale-aware validation messages (NFR-I18N-03)
- [x] Schema-level conditional field definitions (FR-SCHEMA-04)
- [x] Field dependency declarations in `.meta()`
- [x] Validation that respects conditional state
- [x] Form subdirectory structure with colocated translations (NFR-I18N-01-B)
- [x] Form type `getMessages()` for dynamic translation loading

---

## M-003: Form Routing & Rendering Layer [status: complete] [depends: M-002] [docs: docs/CONVENTIONS.md]

> React Hook Form integration with base input components and validation.

### Features
- [x] Dynamic route which loads the correct schema, translations et.c by matching the form id to a form object. (FR-RENDER-06)
- [x] React Hook Form integration (FR-RENDER-01)
- [x] Base input components (text, select, checkbox, radio, checkbox-group)
- [x] Error state visualization with proper a11y (FR-RENDER-04)
- [x] Runtime conditional field visibility logic
- [x] Fixed re-render issue: `useWatch` now only subscribes to specific dependency fields
- [x] Refactored component architecture for M-005 preparation:
  - `FormRenderer` (orchestrator) + `FieldRenderer` (routes to field types)
  - `WrappedText`, `WrappedSelect`, `WrappedCheckbox`, `WrappedRadio`, `WrappedCheckboxGroup` field components
  - `FieldWrapper` shared component (label, description, error - ready for AI state)
  - `useFieldIds` hook for DRY ID generation
- [x] Static generation support via `generateStaticParams()`:
  - Forms declare `messages: { en: () => import(...), sv: () => import(...) }`
  - Locales inferred from `messages` keys (no separate array)
  - `getMessages(form, locale)` utility to load messages
  - `getForms()` function for iterating all forms
- [x] Form layout features:
  - 2-column grid layout with `gridColumn` property ("full", "half", "start", "end")
  - Section headers via `sectionKey` property
  - Multi-column options for radio/checkbox-group via `optionsColumns` property

### Deferred
- ~~Loading/streaming state components (FR-RENDER-05)~~ → Moved to M-005 (needed for AI streaming)
- ~~Form-level and field-level validation display~~ → Future consideration: schema serialization for client-side validation (see research notes on TypeBox/JSON Schema approach)

---

## M-004: AI Chat API [status: complete] [depends: M-002] [docs: docs/API.md, docs/ARCHITECTURE.md]

> Core AI endpoint with streaming responses and tool definitions.

### Features
- [x] Effect-driven API endpoint.
- [x] Effect pipelines with error handling, logging, and tracing spans (observability foundation for M-010)
- [x] `/api/chat` route handler with streaming (Vercel AI SDK v6)
- [x] FormContext assembly from server-side schema + client field state
- [x] `editField` tool - suggest values with reasoning (FR-AI-01)
- [x] `highlightField` tool - visual focus direction (FR-AI-02)
- [x] `navigateForm` tool - multi-step form navigation
- [x] System prompt construction from form configuration
- [x] AI responses in user's language (NFR-I18N-04) - locale passed to prompt with instruction
- [x] AI context awareness of field dependencies and conditional state
- [x] OpenTelemetry instrumentation setup (`instrumentation.ts`, `@vercel/otel`)
- [x] Effect spans nested under Next.js automatic spans via `Tracer.withSpanContext`

---

## M-005: AI-Wrapped Input Components [status: complete] [depends: M-003, M-004] [docs: docs/CONVENTIONS.md, docs/ACCESSIBILITY.md]

> AIInputWrapper pattern connecting form inputs to AI tool responses.
>
> **Design spec**: [milestones/M-005-ai-wrapped-inputs.md](milestones/M-005-ai-wrapped-inputs.md)

### Preparation (done in M-003)
- [x] Hook skeletons created in `src/hooks/`:
  - `types.ts` - FieldValue, EditSuggestion, FieldHandler types
  - `use-field-handlers.tsx` - FieldHandlersProvider context + registry
  - `use-field-state.tsx` - Per-field state hook (skeleton)
  - `use-client-tools.tsx` - AI tool execution bridge
- [x] `FieldWrapper` component ready to accept `isHighlighted`, `editSuggestion` props
- [x] Wrapped field components (`wrapped-*.tsx`) structured for AI state integration

### Features
- [x] useChat() results in a React context (`ChatProvider`), for modular implementation
- [x] Smart client/server component composition pattern (`FormPageClient`, `ChatWidgetShell`)
- [x] Implement `useFieldState` hook with RHF useController + local AI state
- [x] FieldWrapper extended with highlight/suggestion states (FR-RENDER-02)
- [x] Visual feedback for AI actions: highlight ring, suggestion UI (FR-RENDER-03)
- [x] `useClientTools` hook for client-side tool execution, wired to ChatProvider
- [x] Field handler registry via `FieldHandlersProvider` for AI targeting
- [x] AI suggestion accept/reject UI (`SuggestionUI` component)
- [x] Proper ARIA attributes for AI announcements (aria-live regions, roles

### Issues
- [x] Chat stuck in streaming state after tool call (awaiting addToolOutput seems to cause this.)

---

## M-006: RAG Integration [status: complete] [depends: M-004] [docs: docs/DEPLOYMENT.md]

> ChromaDB vector database for contextual knowledge retrieval.

### Features
- [x] ChromaDB service setup (Python/FastAPI wrapper) - `chroma/main.py`
- [x] Document ingestion pipeline (FR-RAG-02) - `chroma/ingest.py`
- [x] `searchKnowledge` tool implementation (FR-RAG-03) - queries ChromaDB via HTTP
- [x] Query-based retrieval with context injection (FR-RAG-04) - system prompt includes collection name
- [x] RAG result caching (LRU, 1h TTL) - `ChromaService` with built-in LRU cache

### Infrastructure
- [x] Docker Compose for local development (`docker-compose.yml`)
- [x] Upsun deployment configuration (`.upsun/config.yaml`)
- [x] Knowledge collection config in `AIConfiguration.knowledgeCollection`
- [x] Registration form knowledge files (`formsurf/src/forms/registration/knowledge/`)

---

## M-007: Accessibility & Mobile [status: in_progress] [depends: M-005] [docs: docs/ACCESSIBILITY.md]

> WCAG 2.1 AA compliance and mobile-first responsive design.

### Features
- [ ] Full screen reader support with aria-live regions (NFR-A11Y-02)
  - [x] Chat drawer: `aria-label`, `aria-expanded`, `aria-controls`, `SheetDescription` with `sr-only`
- [ ] Keyboard navigation for all interactive elements (NFR-A11Y-03)
  - [x] Chat drawer: Escape to close, proper focus management (focus returns to FAB on close)
- [ ] High contrast mode support (NFR-A11Y-04)
- [x] Reduced motion support (NFR-A11Y-05)
  - [x] Chat drawer: `prefers-reduced-motion` disables animations
  - [x] Form layout: `motion-reduce:transition-none` on margin transition
- [ ] Mobile-first responsive design (NFR-MOBILE-01)
  - [x] Chat drawer: Bottom sheet on mobile (80vh max), right drawer on desktop (400px)
  - [x] Form layout: Full width on mobile, responsive margin on desktop
- [ ] Touch-optimized inputs (NFR-MOBILE-02)
- [ ] Mobile keyboard optimization (NFR-MOBILE-03)
- [ ] RTL language support (NFR-I18N-02)
- [ ] axe-core automated accessibility tests

---

## M-008: Voice Integration [status: needs_planning] [depends: M-005]

> LiveKit voice interactions - requires stakeholder input on scope and UX.

### Features
- [ ] LiveKit integration research and setup (FR-VOICE-03)
- [ ] Voice input for form fields (FR-VOICE-01)
- [ ] Voice-mode for AI assistant (FR-VOICE-02)
- [ ] Push-to-talk and continuous modes (FR-VOICE-04)
- [ ] Voice-to-text field filling

---

## M-009: Production Hardening [status: pending] [depends: M-004, M-006] [docs: docs/PRODUCTION.md]

> Security, rate limiting, and observability for production deployment.

### Features
- [ ] Environment validation with @t3-oss/env-nextjs
- [x] Rate limiting on AI endpoints
- [x] Bot protection middleware (naive user-agent parsing via `userAgent()`)
- [x] Input validation guardrails (prompt injection detection on messages + form fields)
- [x] Global system prompt security rules (scope restriction, manipulation resistance)
- [x] Rate limiting by IP address
- [ ] Error tracking setup (NFR-OBS-03)

---

## M-010: Observability [status: pending] [depends: M-009]

> OpenTelemetry tracing and metrics for production monitoring.

### Preparation (done in M-004)
- [x] OpenTelemetry instrumentation setup (`instrumentation.ts`, `@vercel/otel`)
- [x] Effect spans and structured logging in API routes
- [x] Effect spans nested under Next.js automatic spans

### Features
- [ ] OTLP exporter configuration (endpoint, authentication)
- [ ] AI interaction tracing visualization (NFR-OBS-02)
- [ ] Performance metrics collection (NFR-OBS-03)
- [ ] Wide events via OTEL attributes and Effect (NFR-OBS-04)
- [ ] Trace backend setup (Jaeger, Tempo, or cloud provider)

---

## M-011: Deployment & Infrastructure [status: pending] [depends: M-006, M-009] [docs: docs/DEPLOYMENT.md]

> Upsun deployment configuration for Next.js and ChromaDB services.

### Features
- [ ] Upsun configuration (.upsun/config.yaml)
- [ ] ChromaDB service deployment
- [ ] Environment variable management
- [ ] Health check endpoints
- [ ] Caching strategy implementation (Redis/Valkey)
- [ ] Scaling configuration

---

## M-012: SaaS Integrations [status: future] [depends: M-009]

> Third-party SaaS integrations for enhanced security and monitoring. Evaluate based on production needs.

### Features
- [ ] Arcjet bot protection (evaluate if naive user-agent parsing is insufficient)
- [ ] LLM-based prompt injection detection (multilingual semantic analysis, replaces regex patterns)
- [ ] OpenAI Moderation API for content policy enforcement (adds 200-500ms latency, consider for non-streaming or post-hoc validation only)
- [ ] Error tracking SaaS (Sentry, etc.)
- [ ] Analytics integration
