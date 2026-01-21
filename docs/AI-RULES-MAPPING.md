# AI Rules Mapping

This document maps all AI development rules to their source in CLAUDE.md and documentation, ensuring traceability and maintainability.

## Purpose

- **Traceability**: Every rule traces back to a documented convention
- **Maintainability**: When source docs change, this mapping identifies affected rules
- **Consistency**: Ensures all three tools (Cursor, Claude Code, OpenCode) follow the same conventions

## Cursor Rules

| Rule File | Source Section | Key Requirements |
|-----------|---------------|------------------|
| `00-project-overview.mdc` | CLAUDE.md: Quick Reference | Stack overview, architecture layers, pnpm requirement |
| `10-architecture.mdc` | CLAUDE.md: Architecture Overview | Three-layer separation (Client → API → AI), context management |
| `20-style-and-patterns.mdc` | CLAUDE.md: Key Conventions | Zod v4 with `.meta()`, Effect error handling, Tailwind only |
| `30-testing-and-quality.mdc` | CLAUDE.md: Common Commands | Vitest, Playwright, axe-core, test repository code only |
| `40-tooling-and-commands.mdc` | CLAUDE.md: Common Commands | pnpm, Docker Compose, CLI-first config |
| `50-agentic-patterns.mdc` | Best Practices | Task decomposition, tool selection, verification checkpoints |
| `60-context-management.mdc` | CLAUDE.md: Context Management | Priority loading, RAG optimization, token budgets |
| `70-error-recovery.mdc` | CLAUDE.md: Error Handling | Effect patterns, graceful degradation, retry strategies |
| `90-safety-and-guardrails.mdc` | CLAUDE.md: Security & Hardening | Rate limiting, input sanitization, PII redaction |

## Claude Code Commands

| Command | Source Section | Purpose |
|---------|---------------|---------|
| `fix-issue.md` | CLAUDE.md: Common Commands | GitHub issue workflow with verification |
| `tdd.md` | CLAUDE.md: Testing Philosophy | Test-driven development workflow |
| `plan.md` | N/A (workflow) | Exploration and planning (no edits) |
| `review-pr.md` | docs/PRODUCTION.md, docs/ACCESSIBILITY.md | PR review with security and a11y checks |
| `refactor.md` | CLAUDE.md: Key Conventions | Safe refactoring with baseline verification |

## OpenCode Agents

| Agent | Source Section | Purpose |
|-------|---------------|---------|
| `architect` | docs/ARCHITECTURE.md | System design, three-layer architecture |
| `security-reviewer` | docs/PRODUCTION.md | Security audit, rate limiting, sanitization |
| `a11y-auditor` | docs/ACCESSIBILITY.md | WCAG 2.1 AA compliance |
| `form-designer` | CLAUDE.md: Form management | Zod schema design with AI metadata |

## Claude Skills

Skills provide detailed implementation patterns for specific domains. Located in `.claude/skills/`.

| Skill | Source Section | Purpose |
|-------|---------------|---------|
| `deployment` | docs/DEPLOYMENT.md | Upsun, Docker, caching strategies |
| `effect-patterns` | CLAUDE.md: Error Handling | Effect library patterns, typed errors |
| `form-field-hooks` | CLAUDE.md: Main Deliverables | Hook architecture, render optimization |
| `optional-integrations` | CLAUDE.md: Skills Reference | Observability, workflows, auth |
| `vercel-react-best-practices` | Vercel Engineering | 45 React/Next.js optimization rules |
| `web-design-guidelines` | Vercel Labs | UI compliance checks |

## Cross-Reference: CLAUDE.md Sections

| CLAUDE.md Section | Cursor Rules | Claude Commands | OpenCode | Skills |
|-------------------|--------------|-----------------|----------|--------|
| Quick Reference | 00-project-overview | - | project config | - |
| Architecture Overview | 10-architecture | - | architect agent | - |
| Key Conventions | 20-style-and-patterns | refactor | instructions | effect-patterns |
| Context Management | 60-context-management | - | context config | - |
| Error Handling (Effect) | 70-error-recovery | refactor | - | effect-patterns |
| Security & Hardening | 90-safety-and-guardrails | review-pr | security-reviewer | deployment |
| Common Commands | 30-testing, 40-tooling | fix-issue, tdd | commands | - |
| Testing Philosophy | 30-testing-and-quality | tdd | - | - |
| Form management | 20-style-and-patterns | - | form-designer | form-field-hooks |
| Accessibility | 30-testing-and-quality | review-pr | a11y-auditor | - |
| Skills Reference | - | - | - | all skills |

## Verification Checklist

### When CLAUDE.md Changes

1. Identify affected sections using this mapping
2. Update corresponding Cursor rules
3. Update corresponding Claude Code commands
4. Update OpenCode agent instructions if needed
5. Update this mapping document

### Automated Verification

```bash
# Verify all rules reference CLAUDE.md
grep -l "CLAUDE.md" .cursor/rules/*.mdc

# Verify all commands have source comments
grep -l "Source:" .claude/commands/*.md

# Verify opencode.json is valid
cat opencode.json | jq .

# Verify settings.json is valid
cat .claude/settings.json | jq .
```

### Manual Verification

- [ ] Each Cursor rule contains `<!-- Source: ... -->` comment
- [ ] Each Claude command references its source documentation
- [ ] OpenCode agents have instructions referencing source docs
- [ ] No rule contradicts CLAUDE.md conventions

## Rule Versioning

| Rule | Last Updated | CLAUDE.md Version |
|------|--------------|-------------------|
| 50-agentic-patterns.mdc | 2026-01-20 | 1.0 |
| 60-context-management.mdc | 2026-01-20 | 1.0 |
| 70-error-recovery.mdc | 2026-01-20 | 1.0 |
| review-pr.md | 2026-01-20 | 1.0 |
| refactor.md | 2026-01-20 | 1.0 |
| deployment (skill) | 2026-01-20 | 1.0 |
| effect-patterns (skill) | 2026-01-20 | 1.0 |
| form-field-hooks (skill) | 2026-01-20 | 1.0 |
| optional-integrations (skill) | 2026-01-20 | 1.0 |
| vercel-react-best-practices (skill) | 2026-01-20 | 1.0 |
| web-design-guidelines (skill) | 2026-01-20 | 1.0 |

## Adding New Rules

When creating a new rule:

1. Identify the source section in CLAUDE.md or docs/
2. Add `<!-- Source: ... -->` comment to the rule file
3. Update this mapping document
4. Ensure the rule doesn't contradict existing rules

## Resolving Conflicts

If rules conflict between tools:

1. CLAUDE.md is the authoritative source
2. Update conflicting rules to match CLAUDE.md
3. Document any intentional deviations in this file
4. Notify team of changes

## Tool-Specific Notes

### Cursor
- Rules use `.mdc` format with frontmatter
- `globs` determine when rules apply
- `alwaysApply: true` for global rules

### Claude Code
- Commands use markdown format
- `$ARGUMENTS` placeholder for user input
- Settings in `.claude/settings.json`

### OpenCode
- Config in `opencode.json`
- Agents have inline instructions
- Workflows define multi-step processes
