# Product Requirements Document (PRD)

## AI-Assisted Forms Framework

**Version**: 1.0  
**Last Updated**: 2026-01-14  
**Status**: Draft

---

## 1. Vision & Problem Statement

### Vision

Create a framework for building AI-assisted forms that actively guide users through complex form completion with real-time suggestions, voice interactions, and intelligent analysis.

### Problem

Complex forms are frustrating:
- Users abandon forms due to confusion or uncertainty
- Users abandon forms due to complexity
- Validation errors appear only after submission
- No contextual help when users are stuck
- Accessibility is often an afterthought
- Mobile form experiences are poor
- I can't talk to the form
- Complex terminology and ambiguity in how questions are interpreted

### Solution

An AI-powered form framework that:
- Provides real-time dynamic guidance as users fill forms
- Suggests values, edits and change based on context and user queries
- Supports voice-based form filling via LiveKit
- Uses RAG to provide domain-specific help
- Prioritizes accessibility and mobile experience
- Can fill out form from a file upload

---

## 2. User Personas

### Primary: Form User

**Profile**: End-user completing a complex form (application, registration, survey)

**Needs**:
- Clear visual separation for each field, with proper labels and descriptions.
- Relevant error messages on both field- and global level.
- Clear guidance on what each field requires and why it matters in the context of the form.
- Help when stuck or confused
- Voice input option for accessibility/convenience
- Access to AI derived expertise via RAG knowledge with all relevant knowledge and expertise potentially useful and required by the form filler.
- Mobile-friendly experience

**Frustrations**:
- Poor mobile experience with custom inputs (select boxes, popovers).
- Unclear field requirements
- No help available when confused
- Hard to find contextual resources related to the form
- Has to manually transfer information that already exists in files and other data formats


### Secondary: Form Builder

**Profile**: Developer creating AI-assisted forms

**Needs**:
- Simple schema-based form definition
- Customizable AI behavior per form/field
- Clear documentation and examples

**Frustrations**:
- Complex AI integration requirements
- Poor TypeScript support
- Inconsistent component behavior
- Poor logging
- Poor testing

---

## 3. Functional Requirements

### 3.1 Form Definition (FR-SCHEMA)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-SCHEMA-01 | Forms defined using Zod v4 schemas | Must |
| FR-SCHEMA-02 | Field-level AI metadata (hints, dependencies, metadata for rendering, field type) | Must |
| FR-SCHEMA-03 | Form-level AI context (system prompt) | Must |
| FR-SCHEMA-04 | Support for conditional fields | Should |
| FR-SCHEMA-05 | Schema validation generates TypeScript types | Must |

### 3.2 AI Assistance (FR-AI)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-AI-01 | Makes edit suggestions via tool calls which the user can confirm or deny | Must |
| FR-AI-02 | Field highlighting via tool calls for focus direction and visual aid for the user when responding about specific fields | Must |
| FR-AI-04 | support for RAG to add additional knowledge for the AI that might be relevant to the form and helping the user with the form | Should |

### 3.3 Voice Interactions (FR-VOICE)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-VOICE-01 | Voice input for form fields | Should |
| FR-VOICE-02 | Voice-mode for AI assistant | Should |
| FR-VOICE-03 | LiveKit integration | Should |
| FR-VOICE-04 | Push-to-talk and continuous modes | Could |

### 3.4 Form Rendering (FR-RENDER)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-RENDER-01 | React Hook Form integration | Must |
| FR-RENDER-02 | AI-wrapped input components | Must |
| FR-RENDER-03 | Visual feedback for AI actions | Must |
| FR-RENDER-04 | Error state visualization | Must |
| FR-RENDER-05 | Loading/streaming states | Must |
| FR-RENDER-06 | Routing | Must |

### 3.5 RAG Integration (FR-RAG)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-RAG-01 | ChromaDB for document storage | Must |
| FR-RAG-02 | Document ingestion pipeline | Must |
| FR-RAG-03 | Query-based retrieval | Must |
| FR-RAG-04 | Context injection into prompts | Must |

---

## 4. Non-Functional Requirements

### 4.1 Accessibility (NFR-A11Y)

| ID | Requirement | Priority |
|----|-------------|----------|
| NFR-A11Y-01 | WCAG 2.1 AA compliance | Must |
| NFR-A11Y-02 | Full screen reader support | Must |
| NFR-A11Y-03 | Keyboard navigation | Must |
| NFR-A11Y-04 | High contrast mode support | Should |
| NFR-A11Y-05 | Reduced motion support | Should |

### 4.2 Internationalization (NFR-I18N)

| ID | Requirement | Priority |
|----|-------------|----------|
| NFR-I18N-01 | NextIntl integration | Must |
| NFR-I18N-02 | RTL language support | Should |
| NFR-I18N-03 | Locale-aware validation | Should |
| NFR-I18N-04 | AI responses in user's language | Should |

### 4.3 Performance (NFR-PERF)

| ID | Requirement | Priority |
|----|-------------|----------|
| NFR-PERF-01 | First contentful paint < 1.5s | Must |
| NFR-PERF-02 | AI response streaming < 200ms TTFB | Should |
| NFR-PERF-03 | Form re-renders minimized | Must |
| NFR-PERF-04 | Mobile performance optimized | Must |

### 4.4 Mobile (NFR-MOBILE)

| ID | Requirement | Priority |
|----|-------------|----------|
| NFR-MOBILE-01 | Responsive design (mobile-first) | Must |
| NFR-MOBILE-02 | Touch-optimized inputs | Must |
| NFR-MOBILE-03 | Mobile keyboard optimization | Should |
| NFR-MOBILE-04 | Offline form state preservation | Could |

### 4.5 Observability (NFR-OBS)

| ID | Requirement | Priority |
|----|-------------|----------|
| NFR-OBS-01 | OpenTelemetry integration | Should |
| NFR-OBS-02 | AI interaction tracing | Should |
| NFR-OBS-03 | Error tracking | Must |
| NFR-OBS-04 | Performance metrics | Should |
| NFR-OBS-05 | Wide Events via OTEL Attributes and Effect | Must |

NFR-OBS-05 is the least served of these: `Effect.annotateCurrentSpan`
appears once in the codebase (`RetrievalService`), against 46
`Effect.withSpan` call sites. Spans exist; the attributes that would
make them wide events mostly do not.

---

## 5. Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Form completion rate | > 85% | Analytics |
| Time to complete | 30% reduction vs. non-AI | A/B test |
| Accessibility score | 100% axe-core pass | Automated tests |
| User satisfaction | > 4.0/5.0 | Post-form survey |
| Mobile completion rate | Parity with desktop | Analytics |

---

## 6. Out of Scope (v1.0)

- Form builder UI 
- Self-hosted LLM (cloud providers only)
- Offline AI functionality
- PDF form import

---

## 7. Dependencies

| Dependency | Purpose | Risk |
|------------|---------|------|
| Vercel AI SDK v7 | AI streaming | Low (stable) |
| AI SDK OpenAI Provider | AI provider | Low |
| ChromaDB | Vector storage | Medium (self-hosted) |
| LiveKit | Voice | Medium (integration complexity) |
| Effect | Error handling | Low (pure TypeScript) |
| React Hook Form | Form State Handling | ??? |

