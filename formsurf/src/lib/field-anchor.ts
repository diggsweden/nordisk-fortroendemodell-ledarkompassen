/**
 * The DOM id of a field's wrapper — the link target the error summary points
 * at.
 *
 * Derived from the field id rather than React's `useId`, which the wrapper
 * uses for its input/label/error ids: those are generated per render tree and
 * unknowable to anything outside the field, so a summary rendered elsewhere in
 * the form could not write an href for them. One wrapper exists per field id,
 * so this stays unique.
 */
export function fieldAnchorId(fieldId: string): string {
  return `field-${fieldId}`;
}
