# Skills Index

This directory contains specialized skills for AI coding assistants. Each skill provides domain-specific patterns and guidance.

## Quick Reference

| Skill | Purpose | When to Use |
|-------|---------|-------------|
| [form-field-hooks](form-field-hooks/SKILL.md) | Hook specs, rendering optimization | Working on hooks or input components |
| [effect-patterns](effect-patterns/SKILL.md) | Typed error handling, DI | Error handling, services, Effect library |
| [deployment](deployment/SKILL.md) | Caching, Upsun, infrastructure | Docker, deployment configs, scaling |
| [optional-integrations](optional-integrations/SKILL.md) | Observability, workflows, auth | Adding OpenTelemetry, Better Auth, workflows |
| [roadmap-management](roadmap-management/SKILL.md) | Milestone/feature tracking, dependencies | Managing roadmaps, planning milestones |
| [vercel-react-best-practices](vercel-react-best-practices/SKILL.md) | React/Next.js performance | Writing, reviewing, or optimizing React code |
| [web-design-guidelines](web-design-guidelines/SKILL.md) | UI compliance, accessibility | UI review, accessibility audits |

## Skill Details

### form-field-hooks

**Triggers:**
- Editing files in `src/hooks/`
- Editing files in `src/components/inputs/`
- Implementing new form input types
- Debugging re-render issues in forms

**Key Topics:** `useFieldState`, `useFieldHandlers`, `useClientTools`, ref-based registries, keystroke isolation

---

### effect-patterns

**Triggers:**
- Editing files in `src/lib/effect/`
- Files using `Effect` or `pipe` imports
- Implementing error handling
- Creating services or layers

**Key Topics:** `Effect.tryPromise`, `Context.Tag`, `Data.TaggedError`, service layers, typed errors

---

### deployment

**Triggers:**
- Editing `docker-compose*.yml`
- Editing `.upsun/` files
- Deployment tasks
- Caching implementation
- Infrastructure changes

**Key Topics:** Upsun, Docker Compose, caching strategies (Redis/Valkey, LRU, ISR), environment variables

---

### optional-integrations

**Triggers:**
- Implementing observability
- Adding OpenTelemetry
- Durable workflows
- Authentication setup
- Better Auth integration

**Key Topics:** `@vercel/otel`, Workflow DevKit, Better Auth, instrumentation

---

### roadmap-management

**Triggers:**
- Editing `.planning/ROADMAP.md`
- Working on milestone features
- Asked to update roadmap status
- Planning new milestones
- Checking project progress

**Key Topics:** Milestones (M-XXX), Features (checkboxes), status markers (`pending`, `in_progress`, `needs_planning`), dependency tracking, documentation references

**Related Commands:**
- `/project:new-roadmap` - Generate roadmap from PRD

---

### vercel-react-best-practices

**Triggers:**
- Writing new React components or Next.js pages
- Implementing data fetching
- Reviewing code for performance issues
- Refactoring React/Next.js code
- Optimizing bundle size or load times

**Key Topics:** 45 rules across 8 categories (async, bundle, server, client, rerender, rendering, js, advanced)

**Sub-resources:**
- `AGENTS.md` - Full compiled document
- `rules/*.md` - Individual rule files

---

### web-design-guidelines

**Triggers:**
- Asked to "review my UI"
- Asked to "check accessibility"
- Asked to "audit design"
- Asked to "review UX"
- Asked to "check my site against best practices"

**Key Topics:** Web Interface Guidelines, accessibility compliance, design patterns

---

## Usage

### In Claude Code

Skills are automatically triggered based on file patterns and task context. You can also explicitly request a skill:

```
Read .claude/skills/effect-patterns/SKILL.md for error handling guidance
```

### In Cursor

Reference skills from rules or request them directly:

```
Follow the patterns in .claude/skills/form-field-hooks/SKILL.md
```

### In OpenCode

Agents can reference skills in their instructions:

```json
{
  "instructions": "Follow patterns in .claude/skills/effect-patterns/SKILL.md"
}
```

## Adding New Skills

1. Create a new directory: `.claude/skills/<skill-name>/`
2. Add `SKILL.md` with frontmatter:
   ```yaml
   ---
   name: skill-name
   description: Brief description
   triggers:
     - trigger condition 1
     - trigger condition 2
   ---
   ```
3. Update this INDEX.md with the new skill
4. Reference from `.cursor/README.md` if applicable
