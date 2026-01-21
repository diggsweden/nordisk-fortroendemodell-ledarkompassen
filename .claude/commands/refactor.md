# /project:refactor — Safe Refactoring Workflow

<!-- Source: CLAUDE.md: Key Conventions, Error Handling (Effect) -->

You are performing a refactoring task. Follow this workflow to ensure safety.

## Phase 1: Understand Scope

1. Read the code to be refactored
2. Identify all usages with Grep: search for the symbol being refactored
3. Map dependencies and dependents
4. Understand test coverage for affected code

## Phase 2: Establish Baseline

Run all verification commands BEFORE making changes:
```bash
pnpm run typecheck  # Must pass
pnpm run lint       # Must pass
pnpm run test       # Note passing/failing count
```

Save the baseline state mentally - you'll compare against this after refactoring.

## Phase 3: Refactor Incrementally

### Rules
- **One logical change per commit**
- **Run typecheck after each change**
- **Run tests after modifying each file**
- **Never skip verification**

### Approach
1. Make smallest possible change
2. Verify: `pnpm run typecheck`
3. If tests affected, run: `pnpm run test`
4. Commit if passing
5. Repeat

### Effect Refactoring Pattern

When refactoring to Effect error handling:
```typescript
// Before: Silent failure
async function fetchData() {
  try {
    return await api.get('/data');
  } catch {
    return null; // Silent failure - BAD
  }
}

// After: Explicit Effect handling
const fetchData = pipe(
  Effect.tryPromise({
    try: () => api.get('/data'),
    catch: (e) => new FetchError({ cause: e })
  }),
  Effect.mapError(handleError)
);
```

## Phase 4: Verify Completeness

After all changes:
```bash
pnpm run typecheck  # Must still pass
pnpm run lint       # Must still pass
pnpm run test       # Count must match or improve
pnpm run build      # Must succeed
```

### Verification Checklist
- [ ] No new TypeScript errors
- [ ] No new lint warnings
- [ ] Test count same or higher
- [ ] Build succeeds
- [ ] No console errors in dev

## Rollback Strategy

If verification fails:
1. `git stash` current changes
2. Identify the breaking commit: `git log --oneline`
3. Fix incrementally
4. Re-apply stashed changes if needed

## Do Not

- Refactor and add features simultaneously (separate PRs)
- Skip running tests between changes
- Force merge with failing tests
- Change behavior during refactor (that's a feature, not refactor)
- Use `@ts-ignore` to suppress errors (fix them properly)
- Remove backwards compatibility without explicit approval

## CLAUDE.md Conventions to Follow

- Use Effect for error handling (no silent failures)
- Tailwind classes only (no inline styles)
- Named files in subdirectories (not just index.ts)
- pnpm only (not npm/yarn)
- Test repository code only (not library internals)
