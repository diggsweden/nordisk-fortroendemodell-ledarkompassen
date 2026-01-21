# /project:plan — Explore and Plan

<!-- Source: CLAUDE.md -->

> Explore the codebase and create a plan. **No code edits allowed.**

## Workflow

1. **Read context**
   - Read CLAUDE.md fully
   - Check .planning/STATE.md for current focus (if exists)
   - Identify files relevant to the task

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
   - Estimate complexity (small/medium/large)

## Output Format

```markdown
## Task: [Brief description]

### Analysis
- Affected layers: [Client / API / AI]
- Key files: [list]
- Dependencies: [list]

### Plan
1. [Step 1 - specific action]
2. [Step 2 - specific action]
...

### Risks
- [Risk 1]
- [Risk 2]

### Verification
- [ ] TypeScript compiles
- [ ] Tests pass
- [ ] Accessibility maintained
```

## Rules

- DO NOT make any code changes
- DO NOT create or modify files
- DO ask clarifying questions if requirements are ambiguous
- DO reference specific CLAUDE.md sections for decisions
