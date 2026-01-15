# Accessibility Requirements

> Source of truth: [CLAUDE.md](../CLAUDE.md) sections "Do NOT", "Testing Philosophy", PRD NFR-A11Y

---

## Compliance Target

**WCAG 2.1 Level AA**

All features must meet WCAG 2.1 AA compliance. This is a mandatory requirement, not optional.

---

## Core Requirements

| Requirement | Priority | Standard |
|-------------|----------|----------|
| Screen reader support | Must | Full compatibility |
| Keyboard navigation | Must | All interactive elements |
| Focus management | Must | Logical focus order |
| High contrast mode | Should | Support system preference |
| Reduced motion | Should | Respect `prefers-reduced-motion` |

---

## Screen Reader Support

### Announce Dynamic Content

Use `role="alert"` for validation errors and AI suggestions.

```tsx
// AIInputWrapper implementation
<div role="alert" aria-live="polite">
  {validationError}
</div>

<div aria-live="polite">
  {aiSuggestion && `AI suggests: ${aiSuggestion}`}
</div>
```

### Label All Inputs

Every input must have an associated label.

```tsx
// Good
<label htmlFor="email">Email Address</label>
<input id="email" type="email" />

// Also good - using aria-label for icon buttons
<button aria-label="Submit form">
  <SubmitIcon />
</button>

// Bad - missing label
<input type="email" placeholder="Email" />
```

### Describe Field States

```tsx
<input
  id="email"
  aria-invalid={hasError}
  aria-describedby={hasError ? 'email-error' : undefined}
/>
{hasError && (
  <span id="email-error" role="alert">
    {errorMessage}
  </span>
)}
```

---

## Keyboard Navigation

### Focus Order

Ensure logical tab order through form fields.

```tsx
// Use tabIndex only when necessary
// Default DOM order should be correct

// Skip links for long forms
<a href="#main-content" className="sr-only focus:not-sr-only">
  Skip to main content
</a>
```

### Keyboard Shortcuts

| Key | Action |
|-----|--------|
| Tab | Move to next focusable element |
| Shift+Tab | Move to previous focusable element |
| Enter | Submit form / activate button |
| Escape | Close modal / dismiss suggestion |
| Arrow keys | Navigate within select/radio groups |

### Focus Indicators

Never remove focus outlines. Customize them accessibly.

```css
/* Good - visible custom focus */
:focus-visible {
  outline: 2px solid var(--focus-color);
  outline-offset: 2px;
}

/* Bad - removes focus indicator */
:focus {
  outline: none;
}
```

---

## Native HTML Elements

**Prefer native HTML elements over ARIA roles.**

| Do | Don't |
|----|-------|
| `<button>` | `<div role="button">` |
| `<input type="checkbox">` | `<div role="checkbox">` |
| `<select>` | `<div role="listbox">` |
| `<nav>` | `<div role="navigation">` |
| `<main>` | `<div role="main">` |

### When ARIA is Appropriate

Use ARIA only when:
- Native HTML doesn't provide the semantics needed
- You need to communicate dynamic state changes
- Custom components require additional context

```tsx
// Custom disclosure - ARIA needed
<button
  aria-expanded={isOpen}
  aria-controls="panel-content"
>
  Toggle Panel
</button>
<div id="panel-content" hidden={!isOpen}>
  Panel content
</div>
```

---

## AIInputWrapper Accessibility

The wrapper must provide these accessibility features:

### Required ARIA Attributes

```tsx
<AIInputWrapper fieldName={name} validationError={error}>
  {/* Wrapper provides: */}
  {/* - aria-invalid on error */}
  {/* - aria-describedby linking to error/suggestion */}
  {/* - role="alert" for dynamic feedback */}
  {/* - aria-live for AI suggestions */}
</AIInputWrapper>
```

### Implementation Pattern

```tsx
export function AIInputWrapper({ 
  fieldName, 
  validationError, 
  aiSuggestion,
  isHighlighted,
  children 
}) {
  const errorId = `${fieldName}-error`;
  const suggestionId = `${fieldName}-suggestion`;
  
  return (
    <div className={isHighlighted ? 'ring-2 ring-blue-500' : ''}>
      {React.cloneElement(children, {
        'aria-invalid': !!validationError,
        'aria-describedby': [
          validationError && errorId,
          aiSuggestion && suggestionId
        ].filter(Boolean).join(' ') || undefined
      })}
      
      {validationError && (
        <p id={errorId} role="alert" className="text-red-600">
          {validationError}
        </p>
      )}
      
      {aiSuggestion && (
        <p id={suggestionId} aria-live="polite" className="text-blue-600">
          AI suggests: {aiSuggestion}
        </p>
      )}
    </div>
  );
}
```

---

## Motion and Animations

### Respect User Preferences

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

### Tailwind Implementation

```tsx
// Use motion-safe and motion-reduce utilities
<div className="motion-safe:animate-pulse motion-reduce:animate-none">
  Loading...
</div>
```

---

## Color and Contrast

### Minimum Contrast Ratios

| Element | Ratio | WCAG Level |
|---------|-------|------------|
| Normal text | 4.5:1 | AA |
| Large text (18px+) | 3:1 | AA |
| UI components | 3:1 | AA |

### Don't Rely on Color Alone

```tsx
// Good - uses icon AND color
<span className="text-red-600">
  <ErrorIcon className="inline" />
  Error: Invalid email
</span>

// Bad - color only
<span className="text-red-600">
  Error: Invalid email
</span>
```

---

## Testing

### Automated Testing

Use axe-core for automated accessibility testing.

```typescript
import { axe, toHaveNoViolations } from 'jest-axe';

expect.extend(toHaveNoViolations);

test('form has no accessibility violations', async () => {
  const { container } = render(<Form />);
  const results = await axe(container);
  expect(results).toHaveNoViolations();
});
```

### Test Command

```bash
pnpm run test:a11y
```

### Manual Testing Checklist

- [ ] Navigate entire form using only keyboard
- [ ] Test with screen reader (VoiceOver, NVDA)
- [ ] Test with high contrast mode enabled
- [ ] Test with 200% zoom
- [ ] Verify focus indicators are visible
- [ ] Check color contrast ratios
- [ ] Test with reduced motion enabled

---

## Blind Mode

The application supports a "blind mode" for screen reader users:

- All AI suggestions announced via `aria-live`
- Form structure described on load
- Navigation instructions provided
- Voice mode available via LiveKit

---

## Resources

- [WCAG 2.1 Guidelines](https://www.w3.org/TR/WCAG21/)
- [axe-core](https://github.com/dequelabs/axe-core)
- [Testing Library Queries](https://testing-library.com/docs/queries/about)
