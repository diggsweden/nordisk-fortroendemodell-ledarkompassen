# Project Roadmap

> Generated from docs/PRD.md on 2026-01-21
> Draft structure - to be refined through collaborative discussion

---

## M-001: Foundation & Schema Layer [status: pending] [docs: docs/ARCHITECTURE.md, docs/CONVENTIONS.md]

> Project foundation: Zod v4 schemas with AI metadata, TypeScript types, and base project structure.

### Features
- [ ] Project structure setup (Next.js 16, pnpm, TypeScript strict mode)
- [ ] Zod v4 integration with `.meta()` for field-level AI hints (FR-SCHEMA-01, FR-SCHEMA-02)
- [ ] Form-level AI context/system prompt configuration (FR-SCHEMA-03)
- [ ] TypeScript type generation from schemas (FR-SCHEMA-05)
- [ ] Effect library setup for error handling
- [ ] Base shadcn/ui component installation

---

## M-002: Form Rendering Layer [status: pending] [depends: M-001] [docs: docs/CONVENTIONS.md]

> React Hook Form integration with base input components and validation.

### Features
- [ ] React Hook Form integration (FR-RENDER-01)
- [ ] Base input components (text, select, checkbox, radio)
- [ ] Error state visualization with proper a11y (FR-RENDER-04)
- [ ] Loading/streaming state components (FR-RENDER-05)
- [ ] Form-level and field-level validation display

---

## M-003: AI Chat API [status: pending] [depends: M-001] [docs: docs/API.md, docs/ARCHITECTURE.md]

> Core AI endpoint with streaming responses and tool definitions.

### Features
- [ ] `/api/chat/:form-id` route handler with streaming (Vercel AI SDK v6)
- [ ] FormContext assembly from server-side schema + client field state
- [ ] `editField` tool - suggest values with reasoning (FR-AI-01)
- [ ] `highlightField` tool - visual focus direction (FR-AI-02)
- [ ] `navigateForm` tool - multi-step form navigation
- [ ] System prompt construction from form configuration

---

## M-004: AI-Wrapped Input Components [status: pending] [depends: M-002, M-003] [docs: docs/CONVENTIONS.md, docs/ACCESSIBILITY.md]

> AIInputWrapper pattern connecting form inputs to AI tool responses.

### Features
- [ ] AIInputWrapper component with highlight/suggestion states (FR-RENDER-02)
- [ ] Visual feedback for AI actions (FR-RENDER-03)
- [ ] `useClientTools` hook for client-side tool execution
- [ ] Field handler registry for AI targeting
- [ ] AI suggestion accept/reject UI
- [ ] Proper ARIA attributes for AI announcements

---

## M-005: RAG Integration [status: pending] [depends: M-003] [docs: docs/DEPLOYMENT.md]

> ChromaDB vector database for contextual knowledge retrieval.

### Features
- [ ] ChromaDB service setup (Python/FastAPI wrapper)
- [ ] Document ingestion pipeline (FR-RAG-02)
- [ ] `searchKnowledge` tool implementation (FR-RAG-03)
- [ ] Query-based retrieval with context injection (FR-RAG-04)
- [ ] RAG result caching (LRU, 1h TTL)

---

## M-006: Accessibility & Mobile [status: pending] [depends: M-004] [docs: docs/ACCESSIBILITY.md]

> WCAG 2.1 AA compliance and mobile-first responsive design.

### Features
- [ ] Full screen reader support with aria-live regions (NFR-A11Y-02)
- [ ] Keyboard navigation for all interactive elements (NFR-A11Y-03)
- [ ] High contrast mode support (NFR-A11Y-04)
- [ ] Reduced motion support (NFR-A11Y-05)
- [ ] Mobile-first responsive design (NFR-MOBILE-01)
- [ ] Touch-optimized inputs (NFR-MOBILE-02)
- [ ] Mobile keyboard optimization (NFR-MOBILE-03)
- [ ] axe-core automated accessibility tests

---

## M-007: Internationalization [status: pending] [depends: M-004]

> next-intl integration for multi-language support.

### Features
- [ ] next-intl setup with `[locale]/` routing (NFR-I18N-01)
- [ ] Message extraction and translation files
- [ ] Locale-aware validation messages (NFR-I18N-03)
- [ ] AI responses in user's language (NFR-I18N-04)
- [ ] RTL language support (NFR-I18N-02)

---

## M-008: Voice Integration [status: needs_planning] [depends: M-004]

> LiveKit voice interactions - requires stakeholder input on scope and UX.

### Features
- [ ] LiveKit integration research and setup (FR-VOICE-03)
- [ ] Voice input for form fields (FR-VOICE-01)
- [ ] Voice-mode for AI assistant (FR-VOICE-02)
- [ ] Push-to-talk and continuous modes (FR-VOICE-04)
- [ ] Voice-to-text field filling

---

## M-009: Conditional Fields [status: needs_planning] [depends: M-002]

> Dynamic form fields based on user input - requires schema design decisions.

### Features
- [ ] Schema-level conditional field definitions (FR-SCHEMA-04)
- [ ] Runtime field visibility logic
- [ ] AI context awareness of field dependencies
- [ ] Validation that respects conditional state

---

## M-010: Production Hardening [status: pending] [depends: M-003, M-005] [docs: docs/PRODUCTION.md]

> Security, rate limiting, and observability for production deployment.

### Features
- [ ] Environment validation with @t3-oss/env-nextjs
- [ ] Rate limiting on AI endpoints (@upstash/ratelimit)
- [ ] Bot protection middleware (Arcjet)
- [ ] Input sanitization guardrails
- [ ] PII redaction in AI outputs
- [ ] Request fingerprinting for rate limits
- [ ] Error tracking setup (NFR-OBS-03)

---

## M-011: Observability [status: pending] [depends: M-010]

> OpenTelemetry tracing and metrics for production monitoring.

### Features
- [ ] OpenTelemetry integration (@vercel/otel) (NFR-OBS-01)
- [ ] AI interaction tracing (NFR-OBS-02)
- [ ] Performance metrics collection (NFR-OBS-04)
- [ ] Wide events via OTEL attributes and Effect (NFR-OBS-04)

---

## M-012: Deployment & Infrastructure [status: pending] [depends: M-005, M-010] [docs: docs/DEPLOYMENT.md]

> Upsun deployment configuration for Next.js and ChromaDB services.

### Features
- [ ] Upsun configuration (.upsun/config.yaml)
- [ ] ChromaDB service deployment
- [ ] Environment variable management
- [ ] Health check endpoints
- [ ] Caching strategy implementation (Redis/Valkey)
- [ ] Scaling configuration
