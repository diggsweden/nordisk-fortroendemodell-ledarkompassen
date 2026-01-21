# /project:tdd — Test-Driven Development

<!-- Source: CLAUDE.md: Testing, docs/CONVENTIONS.md -->

> Write failing tests first, then implement to make them pass.

## Workflow

### Phase 1: Understand

1. Read CLAUDE.md for testing conventions
2. Identify the feature/fix requirements
3. Check existing test patterns in the codebase

### Phase 2: Write Failing Tests

1. Create test file following naming convention:
   - Unit: `[name].test.ts` or `[name].test.tsx`
   - E2E: `e2e/[feature].spec.ts`

2. Write tests that:
   - Describe expected behavior clearly
   - Cover happy path and edge cases
   - Include accessibility assertions (axe-core)
   - Use semantic queries (`getByRole`, `getByLabelText`)

3. Run tests to confirm they fail:
   ```bash
   pnpm run test [file]
   ```

### Phase 3: Implement

1. Write minimal code to pass each test
2. Run tests after each change
3. Refactor only when tests pass

### Phase 4: Verify

1. Run full test suite:
   ```bash
   pnpm run test
   pnpm run test:a11y
   ```

2. Run type check:
   ```bash
   pnpm run typecheck
   ```

## Test Patterns

### Component Test Example

```typescript
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';

describe('AITextInput', () => {
  it('displays AI suggestion when provided', () => {
    render(<AITextInput name="email" aiSuggestion="Try: user@example.com" />);
    expect(screen.getByText('Try: user@example.com')).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = render(<AITextInput name="email" label="Email" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
```

## Rules

- DO write tests before implementation
- DO run tests to see them fail first
- DO NOT skip accessibility tests
- DO NOT test library internals (Zod, React Hook Form)
- DO focus on user behavior, not implementation details
