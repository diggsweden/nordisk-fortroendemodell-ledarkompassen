# Cursor Plans

This directory stores implementation plans created during Cursor agent sessions.

## What Are Plans?

Plans are detailed implementation specifications created using Cursor's **Plan Mode** (`Shift+Tab`). Instead of immediately writing code, the agent:

1. Researches the codebase to find relevant files
2. Asks clarifying questions about requirements
3. Creates a detailed implementation plan with file paths and code references
4. Waits for your approval before building

## How to Use

### Creating a Plan

1. Press `Shift+Tab` in the agent input to toggle Plan Mode
2. Describe your task or feature
3. Review the generated plan
4. Click **Save to workspace** to store the plan here

### Plan File Format

Plans are saved as Markdown files with the naming convention:
```
<task-name>_<id>.plan.md
```

### Benefits

- **Documentation**: Creates a record of design decisions
- **Resumability**: Easy to resume interrupted work
- **Context**: Provides context for future agents working on the same feature
- **Review**: Plans can be shared with team members before implementation

## Workflow Tips

1. **Start complex features with a plan** - Use Plan Mode for multi-file changes
2. **Iterate on the plan** - Edit the Markdown directly to refine the approach
3. **Revert and re-plan** - If implementation diverges, revert changes and refine the plan
4. **Reference in PRs** - Link to plans in pull request descriptions

## Related

- [Cursor Agent Best Practices](https://cursor.com/blog/agent-best-practices)
- [CLAUDE.md](../../CLAUDE.md) - Project specifications
- [.cursor/rules/](../rules/) - Agent coding conventions
- [.cursor/commands/](../commands/) - Reusable agent commands
