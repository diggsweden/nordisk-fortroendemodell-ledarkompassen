/**
 * Decides which fields are worth sending to the model as "current field state".
 *
 * Replaces the previous RHF dirty-field filter, which was unreliable: dirty
 * tracking depends on `defaultValues` (empty here, so everything reads dirty
 * once anything subscribes to isDirty) and on render-time subscriptions, so it
 * behaved differently in dev vs prod. This predicate looks only at the field's
 * own state — the value plus AI metadata — so dev and prod agree.
 */

import type {
  EditSuggestion,
  FieldState,
  FieldValue,
} from "@/lib/schemas/field-state";

/**
 * A value carries no information worth sending: unset, blank, or an empty
 * multi-select. Booleans and numbers (including `false` / `0`) are real values.
 */
function isEmptyValue(value: FieldValue | null | undefined): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * The value the field is actually committed to, for prompt purposes.
 *
 * While a suggestion is pending, `suggestEdit` has already written the
 * suggested value into RHF so the input can display it — but the user has not
 * accepted it, so the committed value is still the original. The suggested
 * value travels separately in `editSuggestion.suggestedValue`. Confirmed and
 * rejected suggestions leave RHF holding the correct value already.
 */
export function committedFieldValue(
  rhfValue: FieldValue | null | undefined,
  editSuggestion: EditSuggestion | null | undefined,
): FieldValue | null | undefined {
  if (editSuggestion?.status === "pending") return editSuggestion.originalValue;
  return rhfValue;
}

/**
 * Include a field in the prompt when it has a real value, is highlighted, or
 * carries an edit suggestion (pending suggestions await review; rejected ones
 * tell the model what the user turned down). Confirmed suggestions are covered
 * by their now-non-empty value.
 */
export function shouldSendFieldToModel(
  state: Pick<FieldState, "value" | "isHighlighted" | "editSuggestion">,
): boolean {
  return (
    !isEmptyValue(state.value) ||
    Boolean(state.isHighlighted) ||
    state.editSuggestion != null
  );
}
