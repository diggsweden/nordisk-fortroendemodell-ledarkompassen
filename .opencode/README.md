# OpenCode Configuration

This directory contains OpenCode project configuration that maps to CLAUDE.md conventions.

## Configuration Overview

### Project Config (`opencode.json`)

| Setting | Value | CLAUDE.md Reference |
|---------|-------|---------------------|
| Model | claude-sonnet-4-20250514 (TODO: confirm) | PRD Open Question #1 |
| Instructions | CLAUDE.md | Source of truth |
| Context | `src/**`, `docs/**`, `CLAUDE.md` | Project Structure |
| Priority | CLAUDE.md, PRODUCTION.md, ACCESSIBILITY.md | Critical docs first |

### Mapping to CLAUDE.md

| OpenCode Feature | CLAUDE.md Section |
|------------------|-------------------|
| Project description | Quick Reference |
| Commands (dev, build, test, lint) | Common Commands |
| Context includes | Project Structure |
| Instructions file | Entire document |
| Agents | Architecture, Security, Accessibility |
| Workflows | Agentic patterns |

## Custom Agents

Four specialized agents are configured for domain-specific tasks:

### `architect`
Design system architecture following the three-layer pattern (Client → API → AI).

**Use when:**
- Planning new features
- Designing data flows
- Structuring form context management

**References:**
- docs/ARCHITECTURE.md
- CLAUDE.md: Architecture Overview

### `security-reviewer`
Review code for security vulnerabilities against production requirements.

**Use when:**
- Adding new API endpoints
- Handling user input
- Working with AI responses

**Checks:**
- Rate limiting (`@upstash/ratelimit`)
- Bot protection (`arcjet`)
- PII redaction
- Environment validation
- Input sanitization

**References:**
- docs/PRODUCTION.md
- CLAUDE.md: Security & Hardening

### `a11y-auditor`
Audit accessibility compliance for WCAG 2.1 Level AA.

**Use when:**
- Building new UI components
- Modifying form inputs
- Adding interactive elements

**Checks:**
- Screen reader support (`role="alert"` for errors)
- Keyboard navigation
- Focus management
- Color contrast
- Native HTML over ARIA

**References:**
- docs/ACCESSIBILITY.md
- CLAUDE.md: Accessibility requirements

### `form-designer`
Design Zod v4 schemas with AI metadata for form definitions.

**Use when:**
- Creating new form schemas
- Adding field metadata for AI hints
- Configuring field dependencies

**Patterns:**
```typescript
const schema = z.object({
  email: z.email().meta({
    inputType: 'email',
    aiHint: 'Validate format and suggest corrections',
    dependencies: []
  }),
  role: z.enum(['admin', 'user']).meta({
    inputType: 'select',
    options: [
      { value: 'admin', label: 'Administrator' },
      { value: 'user', label: 'User' }
    ]
  })
});
```

**References:**
- CLAUDE.md: Form management
- CLAUDE.md: AI-Wrapped Inputs

## Workflows

### `feature`
Implement a new feature with full lifecycle.

Steps: `plan` → `implement` → `test` → `review`

### `bugfix`
Fix a bug with verification.

Steps: `diagnose` → `fix` → `verify` → `commit`

### `refactor`
Safe refactoring with baseline comparison.

Steps: `baseline` → `refactor` → `verify` → `commit`

## Usage

OpenCode will automatically:
1. Read `opencode.json` from the project root
2. Load CLAUDE.md as project instructions
3. Include relevant source files in context (prioritized)
4. Provide access to configured commands
5. Make agents available for specialized tasks

## Commands

All commands use pnpm as per CLAUDE.md conventions:

| Command | Description |
|---------|-------------|
| `dev` | Start development server |
| `build` | Production build |
| `test` | Run Vitest unit tests |
| `test:e2e` | Run Playwright e2e tests |
| `test:a11y` | Run axe-core accessibility tests |
| `lint` | ESLint check |
| `typecheck` | TypeScript check |

## Notes

- The model is set to Claude Sonnet but marked as TODO pending confirmation
- All commands reference pnpm as per CLAUDE.md conventions
- Context excludes build artifacts, dependencies, and test files
- Priority files are loaded first when context is constrained
- Agents have domain-specific instructions referencing documentation
