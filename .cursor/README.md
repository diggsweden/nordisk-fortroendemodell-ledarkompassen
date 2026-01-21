# Cursor Agent Configuration

This directory contains configuration for Cursor's AI agent.

## Directory Structure

```
.cursor/
├── README.md           # This file
├── hooks.json          # Automated verification hooks
├── commands/           # Reusable agent commands (/fix-issue, /tdd, etc.)
├── plans/              # Saved implementation plans
└── rules/              # Static context rules (.mdc files)

.claude/
├── commands/           # Synced FROM .cursor/commands/
├── skills/             # Canonical location for all skills
└── settings.json       # Claude Code settings

scripts/
└── sync-agent-config.ts  # Syncs commands between .cursor/ and .claude/
```

## Dual-Agent Support

This repository supports both **Cursor** and **Claude Code**. Configuration is organized as follows:

| Feature | Location | Shared? |
|---------|----------|---------|
| Rules | `.cursor/rules/` | Yes (both tools read from here) |
| Commands | `.cursor/commands/` | Source of truth, synced to `.claude/commands/` |
| Skills | `.claude/skills/` | Canonical location, Cursor references directly |
| Plans | `.cursor/plans/` | Cursor only |
| Hooks | `.cursor/hooks.json` | Cursor only |

## Skills Strategy

All skills live in `.claude/skills/` as the canonical location. Available skills:

| Skill | Purpose | Triggers |
|-------|---------|----------|
| `form-field-hooks` | Hook specs, rendering optimization | `src/hooks/*`, `src/components/inputs/*` |
| `effect-patterns` | Effect library error handling | `src/lib/effect/*`, Effect imports |
| `deployment` | Caching, Upsun, infrastructure | `docker-compose*.yml`, `.upsun/*` |
| `optional-integrations` | Observability, workflows, auth | When adding these features |
| `vercel-react-best-practices` | React/Next.js performance | React components, performance work |
| `web-design-guidelines` | UI compliance | UI/design work |

### Using Skills in Cursor

Cursor can access skills in `.claude/skills/` via:

1. **Direct reference**: The agent can read `.claude/skills/<skill-name>/SKILL.md` when relevant
2. **Rule references**: Rules point to skill files (e.g., "See `.claude/skills/form-field-hooks/SKILL.md`")
3. **Ask the agent**: Request specific skill context when needed

Example: When working on hooks, tell the agent:
```
Read .claude/skills/form-field-hooks/SKILL.md for the hook specifications
```

## Syncing Configuration

Commands are the source of truth in `.cursor/commands/` and sync to `.claude/commands/`:

```bash
# Sync commands between tools
npx tsx scripts/sync-agent-config.ts

# Or add to package.json:
# "sync-agent-config": "tsx scripts/sync-agent-config.ts"
```

Run this after modifying commands to keep both tools in sync.

## Commands

Available commands (invoke with `/` in agent input):

| Command | Purpose |
|---------|---------|
| `/fix-issue` | Fix a GitHub issue systematically |
| `/plan` | Create an implementation plan (no edits) |
| `/refactor` | Safe refactoring with verification |
| `/review-pr` | Comprehensive PR review checklist |
| `/tdd` | Test-driven development workflow |

## Hooks

The `hooks.json` file configures automated verification:

- **stop hook**: Runs `pnpm run typecheck && pnpm run lint` after agent completes

This ensures the agent's work is verified automatically.

## Rules

Rules are organized by topic with numbered prefixes for predictable load order:

| File | Purpose |
|------|---------|
| `00-project-overview.mdc` | Global context (always applied) |
| `10-architecture.mdc` | Three-layer architecture |
| `20-style-and-patterns.mdc` | Code style conventions |
| `30-testing-and-quality.mdc` | Testing philosophy |
| `40-tooling-and-commands.mdc` | Dev commands and Docker |
| `50-agentic-patterns.mdc` | Task decomposition patterns |
| `60-context-management.mdc` | Context window strategies |
| `70-error-recovery.mdc` | Error handling patterns |
| `80-*` | Reserved for future use |
| `90-safety-and-guardrails.mdc` | Security requirements |

### Rule Numbering Strategy

- **00**: Global rules with `alwaysApply: true` - loaded for every file
- **10-70**: Domain-specific rules - loaded based on `globs` patterns
- **80**: Reserved gap for future additions (e.g., performance, internationalization)
- **90**: Safety/guardrails rules - loaded last to ensure security patterns override others

This numbering scheme allows inserting new rules without renumbering existing files.

## Related Documentation

- [CLAUDE.md](../CLAUDE.md) - Central project specifications (~200 lines)
- [docs/](../docs/) - Detailed project documentation
- [.claude/skills/](../.claude/skills/) - Skill files with detailed patterns
