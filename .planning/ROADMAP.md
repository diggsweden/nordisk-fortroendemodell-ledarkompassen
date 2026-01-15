# Development Roadmap

> Source of truth: [CLAUDE.md](../CLAUDE.md) section "Main Deliverables", PRD functional requirements

---

## Phase 1: Core Form Framework

**Focus**: Zod schemas, AI-wrapped inputs, basic rendering

### Deliverables

- [ ] Zod v4 schema system with `.meta()` for AI metadata
- [ ] Form rendering from schema configuration
- [ ] AIInputWrapper component with highlight/suggestion support
- [ ] React Hook Form integration
- [ ] Basic validation and error display
- [ ] Tailwind styling foundation

### Key Files

- `src/lib/schemas/` - Schema definitions
- `src/components/inputs/wrapper.tsx` - AI wrapper
- `src/components/inputs/*.tsx` - Input components

---

## Phase 2: AI Integration

**Focus**: Chat endpoint, tools, streaming responses

### Deliverables

- [ ] `/api/chat` streaming endpoint
- [ ] AI tools implementation:
  - [ ] `editField` - Value suggestions
  - [ ] `highlightField` - Visual highlighting
  - [ ] `searchKnowledge` - RAG queries
  - [ ] `navigateForm` - Multi-step navigation
- [ ] System prompt construction with FormContext
- [ ] Tool response handling in UI
- [ ] Conversation history management

### Key Files

- `src/app/api/chat/route.ts` - Chat endpoint
- `src/app/api/chat/tools.ts` - Tool definitions
- `src/app/api/chat/prompt.ts` - Prompt builder

---

## Phase 3: RAG & Knowledge Base

**Focus**: ChromaDB integration, document ingestion

### Deliverables

- [ ] ChromaDB service setup
- [ ] Document ingestion pipeline
- [ ] `searchKnowledge` tool with RAG
- [ ] Context injection into prompts
- [ ] Embedding caching

### Key Files

- `chroma/main.py` - ChromaDB service
- `chroma/ingest.py` - Ingestion script

---

## Phase 4: Voice Mode

**Focus**: LiveKit integration for voice interactions

### Deliverables

- [ ] LiveKit SDK integration
- [ ] Voice input/output pipeline
- [ ] Toggle in UI for voice mode
- [ ] Push-to-talk and continuous modes
- [ ] Screen reader compatibility

### Key Files

- Voice components (TBD)
- LiveKit configuration

---

## Phase 5: Analysis & Multi-Form

**Focus**: Structured output analysis, form management

### Deliverables

- [ ] Analysis page for form data
- [ ] Structured output generation
- [ ] Form configuration management
- [ ] Agent configuration per form
- [ ] Form switching UI

---

## Phase 6: Production Hardening

**Focus**: Security, performance, observability

### Deliverables

- [ ] Rate limiting on all AI endpoints
- [ ] Bot protection via Arcjet
- [ ] PII redaction guardrails
- [ ] Input sanitization
- [ ] OpenTelemetry instrumentation
- [ ] Caching implementation
- [ ] Load testing

### Key Files

- `src/lib/rate-limit.ts`
- `src/middleware.ts`
- `src/lib/ai/guardrails.ts`

---

## Phase 7: Internationalization

**Focus**: Multi-language support

### Deliverables

- [ ] next-intl setup
- [ ] Translation file structure
- [ ] Locale-based routing
- [ ] RTL support
- [ ] AI responses in user language

### Key Files

- `src/messages/*.json`
- `src/app/[locale]/` routes

---

## Success Metrics

| Metric | Target | Phase |
|--------|--------|-------|
| Form completion rate | > 85% | Phase 2+ |
| Time to complete | 30% reduction | Phase 2+ |
| Accessibility score | 100% axe-core | All |
| AI response TTFB | < 200ms | Phase 2 |
| First contentful paint | < 1.5s | Phase 1 |
