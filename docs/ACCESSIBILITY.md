# Accessibility

**Target: WCAG 2.1 Level AA**

---

## How It Works in This Codebase

Accessibility is handled by `FieldWrapper` (`components/fields/shared/field-wrapper.tsx`) and its companion `getAriaProps()`. Every wrapped field gets:

- **`aria-invalid`** when validation fails
- **`aria-describedby`** linking to description, error, and AI suggestion elements (via `buildDescribedBy()`)
- **`aria-required`** from schema config
- **`aria-live="polite"`** on AI suggestions (via `SuggestionUI`)
- **`role="alert"`** on error display (via `FieldError`)

### FieldWrapper Variants

| Variant | Use Case | Labeling |
|---------|----------|----------|
| `stacked` | Text, select, textarea | `<Label htmlFor={ids.inputId}>` above input |
| `inline` | Checkbox | `<Label>` beside input |
| `fieldset` | Radio/checkbox groups | `<legend>` with `aria-describedby` on container |

### ID Generation

`useFieldIds(fieldId)` generates consistent IDs (`inputId`, `descriptionId`, `errorId`) so aria attributes always resolve. AI suggestion IDs follow the pattern `{inputId}-suggestion`.

---

## Rules

- Prefer native HTML elements over ARIA roles (`<button>` not `<div role="button">`)
- Use ARIA only when native HTML lacks the semantics needed
- Never remove focus outlines — customize via `:focus-visible`
- Don't rely on color alone for state (errors use icon + color + text)
- Use `sr-only` for skip links and screen-reader-only text

---

## Testing

### Manual Checklist

- [ ] Navigate entire form using only keyboard
- [ ] Test with screen reader (VoiceOver / NVDA)
- [ ] Verify focus indicators are visible on all interactive elements
- [ ] Check color contrast ratios meet 4.5:1 (text) and 3:1 (UI components)
- [ ] Test with 200% zoom
- [ ] Test with `prefers-reduced-motion: reduce` enabled

---

## Resources

- [WCAG 2.1 Guidelines](https://www.w3.org/TR/WCAG21/)
- [axe-core](https://github.com/dequelabs/axe-core)
