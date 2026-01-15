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
├── .cursor/rules/               # Cursor IDE rules
│   ├── 00-project-overview.mdc  # Global project context
│   ├── 10-architecture.mdc      # Three-layer architecture
│   ├── 20-style-and-patterns.mdc # Code style (Zod, Effect, Tailwind)
│   ├── 30-testing-and-quality.mdc # Testing patterns
│   ├── 40-tooling-and-commands.mdc # Dev tools
│   ├── 50-agentic-patterns.mdc  # Task decomposition & tool selection
│   ├── 60-context-management.mdc # Token budgets & RAG optimization
│   ├── 70-error-recovery.mdc    # Retry strategies & graceful degradation
│   └── 90-safety-and-guardrails.mdc # Security requirements
├── .claude/                     # Claude Code configuration
│   ├── settings.json            # Project settings
│   └── commands/                # Workflow commands
│       ├── fix-issue.md         # GitHub issue workflow
│       ├── tdd.md               # Test-driven development
│       ├── plan.md              # Exploration & planning
│       ├── review-pr.md         # PR review checklist
│       └── refactor.md          # Safe refactoring
├── .opencode/                   # OpenCode configuration
│   └── README.md                # Agent documentation
├── opencode.json                # OpenCode project config with agents
└── docs/
    ├── AI-RULES-MAPPING.md      # Traceability matrix
    └── ...                      # Additional documentation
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
| [docs/AI-RULES-MAPPING.md](docs/AI-RULES-MAPPING.md) | Rule-to-source traceability |
| [.opencode/README.md](.opencode/README.md) | OpenCode agent documentation |

## License

MIT
