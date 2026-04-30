# Accessibility

**Target: WCAG 2.1 Level AA**

Field-level aria wiring lives in `FieldWrapper` (`formsurf/src/components/fields/shared/field-wrapper.tsx`). Read the component for how it's wired; this doc covers rules and testing.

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
