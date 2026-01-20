# /project:review-pr — PR Review Workflow

<!-- Source: docs/PRODUCTION.md, docs/ACCESSIBILITY.md -->

You are reviewing a pull request. Follow this workflow to ensure comprehensive review.

## Phase 1: Understand

1. Read the PR description and linked issues
2. View the diff: `gh pr diff $ARGUMENTS`
3. List changed files: `gh pr view $ARGUMENTS --json files`
4. Understand the scope and intent of changes

## Phase 2: Review Checklist

### Code Quality (per CLAUDE.md)
- [ ] Code follows patterns in CLAUDE.md
- [ ] No `@ts-ignore` or type suppressions
- [ ] Effect library used for error handling
- [ ] No inline styles (Tailwind only)
- [ ] Named files in subdirectories (not just index.ts)

### Security (per docs/PRODUCTION.md)
- [ ] Rate limiting on new API endpoints (`@upstash/ratelimit`)
- [ ] Input sanitization for user data (`guardrails.input.sanitize`)
- [ ] No hardcoded secrets (use `env.mjs` validation)
- [ ] PII redaction for AI responses (`guardrails.output.piiRedaction`)
- [ ] Bot protection where needed (`arcjet`)

### Accessibility (per docs/ACCESSIBILITY.md)
- [ ] WCAG 2.1 AA compliance
- [ ] `role="alert"` for validation errors
- [ ] Keyboard navigation works
- [ ] Native HTML elements over ARIA where possible
- [ ] Focus indicators visible (never remove `:focus`)

### Testing
- [ ] Unit tests for new functions (Vitest)
- [ ] E2E tests for user flows (Playwright)
- [ ] Accessibility tests included (axe-core)
- [ ] Tests repository code, not library internals

### License Compliance
- [ ] No GPL/AGPL/SSPL runtime dependencies
- [ ] Run `pnpm licenses list` if new dependencies added

## Phase 3: Provide Feedback

Format comments using GitHub's suggestion syntax:
```suggestion
// suggested code
```

Categories:
- **Blocking**: Must fix before merge
- **Suggestion**: Recommended improvement
- **Nitpick**: Optional style preference

## Phase 4: Approve or Request Changes

- Use `gh pr review $ARGUMENTS --approve` if all checks pass
- Use `gh pr review $ARGUMENTS --request-changes` with clear explanation if blocking issues exist

## Rules

- Reference specific CLAUDE.md sections when providing feedback
- Focus on security and accessibility issues as blocking
- Style issues are usually suggestions, not blocking
- Always run `pnpm run typecheck` and `pnpm run lint` on the branch before approving
