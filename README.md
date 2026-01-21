# AI-Core: Agentic Coding Example Project

An example repository demonstrating best practices for AI-assisted development using **Cursor**, **Claude Code**, and **OpenCode**.

## Purpose

This project serves as a reference implementation for setting up effective agentic AI development workflows. It showcases:

- Modular rule files for consistent AI behavior
- Cross-tool configuration that maintains a single source of truth
- Patterns for task decomposition, context management, and error recovery

## Structure

```
.
├── CLAUDE.md                    # Source of truth for all conventions
├── .cursor/                     # Cursor IDE configuration
│   ├── README.md                # Cursor-specific documentation
│   ├── hooks.json               # Automated verification hooks
│   ├── commands/                # Source of truth for commands
│   │   ├── fix-issue.md
│   │   ├── tdd.md
│   │   ├── plan.md
│   │   ├── review-pr.md
│   │   └── refactor.md
│   ├── plans/                   # Saved implementation plans
│   └── rules/                   # Context rules (.mdc files)
│       └── ...                  # 9 rule files (00-90)
├── .claude/                     # Claude Code configuration
│   ├── settings.json            # Project settings
│   ├── commands/                # Synced from .cursor/commands/
│   └── skills/                  # Detailed implementation patterns
│       ├── deployment/
│       ├── effect-patterns/
│       ├── form-field-hooks/
│       ├── optional-integrations/
│       ├── vercel-react-best-practices/
│       └── web-design-guidelines/
├── .opencode/                   # OpenCode configuration
│   └── README.md
├── opencode.json                # OpenCode project config with agents
├── .planning/                   # Project planning
│   ├── ROADMAP.md
│   ├── STATE.md
│   └── todos/
├── scripts/
│   └── sync-agent-config.ts     # Sync commands between tools
└── docs/                        # Project documentation
    ├── PRD.md                   # Product requirements
    ├── ARCHITECTURE.md          # Technical architecture
    ├── STACK.md                 # Tech stack details
    ├── API.md                   # API design
    ├── CONVENTIONS.md           # Code style guide
    ├── ACCESSIBILITY.md         # A11y requirements
    ├── DEPLOYMENT.md            # Deployment guide
    ├── PRODUCTION.md            # Production hardening
    ├── LICENSE-EXCEPTIONS.md    # License policy
    └── AI-RULES-MAPPING.md      # Rule traceability
```

## Key Concepts

### Single Source of Truth
`CLAUDE.md` defines all project conventions. All tool configurations reference and trace back to this document.

### Agentic Patterns
The `50-agentic-patterns.mdc` rule defines:
- **Task decomposition**: Break complex tasks into atomic, verifiable steps
- **Tool selection**: Decision matrix for choosing the right tool
- **Verification checkpoints**: Run checks after each logical change

### Context Management
The `60-context-management.mdc` rule covers:
- Token budget estimation
- Priority-based context loading
- RAG query optimization

### Skills
Detailed implementation patterns in `.claude/skills/`:

| Skill | Purpose |
|-------|---------|
| `deployment` | Caching, Upsun, infrastructure |
| `effect-patterns` | Effect library error handling |
| `form-field-hooks` | Hook specs, rendering optimization |
| `optional-integrations` | Observability, workflows, auth |
| `vercel-react-best-practices` | React/Next.js performance |
| `web-design-guidelines` | UI compliance |

### Specialized Agents (OpenCode)
Four domain-specific agents:
- `architect` - System design
- `security-reviewer` - Security audit
- `a11y-auditor` - Accessibility compliance
- `form-designer` - Zod schema design

## Getting Started

1. **For Cursor**: Rules auto-load from `.cursor/rules/`
2. **For Claude Code**: Use `/project:` commands (e.g., `/project:review-pr`)
3. **For OpenCode**: Agents and workflows defined in `opencode.json`

## Documentation

| Document | Description |
|----------|-------------|
| [CLAUDE.md](CLAUDE.md) | Project conventions (source of truth) |
| [.cursor/README.md](.cursor/README.md) | Cursor configuration guide |
| [.opencode/README.md](.opencode/README.md) | OpenCode agent documentation |
| [docs/AI-RULES-MAPPING.md](docs/AI-RULES-MAPPING.md) | Rule-to-source traceability |

## License

MIT
