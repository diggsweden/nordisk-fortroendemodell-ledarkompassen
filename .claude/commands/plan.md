# /project:plan — Explore and Plan

> Explore the codebase and create a plan. **No code edits allowed.**

## Context

Plans are **ephemeral** — once code exists, the code is the source of truth.

| Plan Type | When | Storage | Lifecycle |
|-----------|------|---------|-----------|
| **Milestone spec** | Complex milestone needs design upfront | `docs/milestones/M-XXX-*.md` | Delete after milestone complete |
| **Task plan** | Immediate implementation work | Cursor Plan Mode or `.plans/` | Delete after code exists |

## Workflow

1. **Read context**
   - Read `docs/ROADMAP.md` for milestones and current state
   - Check if a milestone spec exists in `docs/milestones/`
   - Read `CLAUDE.md` for conventions and patterns

2. **Explore**
   - List key directories to understand structure
   - Read relevant source files
   - Check existing tests for expected behavior
   - Review related documentation

3. **Analyze**
   - Identify affected components/layers
   - Note dependencies and side effects
   - Consider edge cases and error handling
   - Check for accessibility implications

4. **Plan**
   - Break task into discrete, testable steps
   - List files to create/modify
   - Identify potential risks or blockers

## Output Format

```markdown
## Task: [Brief description]

### Analysis
- Milestone: [M-XXX if applicable]
- Affected layers: [Client / API / AI]
- Key files: [list]
- Dependencies: [list]

### Plan
1. [Step 1 - specific action]
2. [Step 2 - specific action]
...

### Risks
- [Risk 1]

### Verification
- TypeScript compiles
- Tests pass
- Accessibility maintained
```

## Rules

- DO NOT make any code changes
- DO NOT create or modify files
- DO ask clarifying questions if requirements are ambiguous
- DO reference `docs/ROADMAP.md` for milestone context
- DO check `docs/milestones/` for existing design specs
