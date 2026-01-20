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
```

## Dual-Agent Support

This repository supports both **Cursor** and **Claude Code**. Configuration is organized as follows:

| Feature | Cursor Location | Claude Code Location |
|---------|----------------|---------------------|
| Rules | `.cursor/rules/` | `.cursor/rules/` (shared) |
| Commands | `.cursor/commands/` | `.claude/commands/` |
| Skills | See below | `.claude/skills/` |
| Plans | `.cursor/plans/` | N/A |
| Hooks | `.cursor/hooks.json` | N/A |

### Shared Configuration

- **Rules** (`.cursor/rules/`) are shared by both tools
- **CLAUDE.md** is the central context document for both

### Tool-Specific Configuration

Commands are duplicated between `.cursor/commands/` and `.claude/commands/` to support both tools. When updating commands, sync both directories.

## Skills Strategy

Skills are currently stored in `.claude/skills/` and include:

- **vercel-react-best-practices**: React/Next.js performance optimization (45 rules)
- **web-design-guidelines**: UI compliance checking

### Using Skills in Cursor

Cursor Skills work via `SKILL.md` files. The skills in `.claude/skills/` can be referenced by:

1. **Direct reference**: Point the agent to `.claude/skills/<skill-name>/SKILL.md`
2. **Context inclusion**: Include skill content in your prompt or rules
3. **Migration**: Copy skill content to `.cursor/rules/` as needed

For the `vercel-react-best-practices` skill, the rules are comprehensive and can be referenced directly:
```
Read .claude/skills/vercel-react-best-practices/SKILL.md for React best practices
```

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

Rules are organized by topic with numbered prefixes:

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
| `90-safety-and-guardrails.mdc` | Security requirements |

## Related Documentation

- [CLAUDE.md](../CLAUDE.md) - Central project specifications
- [docs/](../docs/) - Detailed project documentation
