# /project:fix-issue — Fix GitHub Issue

<!-- Source: CLAUDE.md, docs/CONVENTIONS.md -->

> Systematically fix a GitHub issue using the gh CLI.

## Usage

Provide the issue URL or number:
```
/project:fix-issue https://github.com/org/repo/issues/123
```
or
```
/project:fix-issue #123
```

## Workflow

### Phase 1: Understand the Issue

1. Fetch issue details:
   ```bash
   gh issue view <number> --json title,body,labels,comments
   ```

2. Read CLAUDE.md for relevant context

3. Identify:
   - Root cause (if bug)
   - Acceptance criteria (if feature)
   - Affected files/components

### Phase 2: Plan the Fix

1. Create a plan (see /project:plan)
2. Identify test cases to add
3. Note any documentation updates needed

### Phase 3: Implement

1. Create a feature branch:
   ```bash
   gh issue develop <number> --checkout
   ```
   Or manually:
   ```bash
   git checkout -b fix/<number>-<short-description>
   ```

2. Write tests first (TDD approach)

3. Implement the fix

4. Verify:
   ```bash
   pnpm run typecheck
   pnpm run lint
   pnpm run test
   ```

### Phase 4: Submit

1. Commit with issue reference:
   ```bash
   git commit -m "fix: <description>

   Fixes #<number>"
   ```

2. Create PR:
   ```bash
   gh pr create --fill --web
   ```

## Commit Message Format

```
<type>: <description>

[Optional body explaining why]

Fixes #<issue-number>
```

Types: `fix`, `feat`, `refactor`, `docs`, `test`, `chore`

## Rules

- DO reference the issue number in commits
- DO write tests for bug fixes
- DO update documentation if behavior changes
- DO NOT close issues manually (let PR automation handle it)
- DO NOT force push to shared branches
