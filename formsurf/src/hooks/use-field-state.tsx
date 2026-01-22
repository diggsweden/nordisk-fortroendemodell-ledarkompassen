'use client';

/**
 * useFieldState - Per-field hook combining RHF state with AI state.
 *
 * This hook will be used by wrapped field components to:
 * 1. Connect to React Hook Form via useController
 * 2. Manage local AI state (isHighlighted, editSuggestion)
 * 3. Register handlers with FieldHandlersProvider
 *
 * Key principle: RHF handles values via refs (no re-render on keystroke),
 * while AI state is isolated per-field via local state.
 *
 * TODO: Implement in M-005
 *
 * @example
 * ```tsx
 * const {
 *   // RHF field props
 *   value, onChange, onBlur, ref, error,
 *   // AI state
 *   isHighlighted, editSuggestion,
 *   confirmEditSuggestion, rejectEditSuggestion, clearHighlight,
 * } = useFieldState<string>('email');
 * ```
 */

import type { FieldValue, EditSuggestion, FieldMetadata } from './types';

export type UseFieldStateOptions<T extends FieldValue = FieldValue> = {
  /** Default value for the field */
  defaultValue?: T;
};

export type UseFieldStateReturn<T extends FieldValue = FieldValue> = {
  // RHF field props (will come from useController)
  value: T;
  onChange: (value: T) => void;
  onBlur: () => void;
  ref: React.RefCallback<HTMLElement>;
  error?: { message?: string };

  // AI state
  isHighlighted: boolean;
  editSuggestion: EditSuggestion | null;

  // AI state actions
  confirmEditSuggestion: () => void;
  rejectEditSuggestion: () => void;
  clearHighlight: () => void;

  // Metadata for context building
  getMetadata: () => FieldMetadata;
};

/**
 * Per-field state hook for AI-interactive form fields.
 *
 * TODO: Implement in M-005. Currently throws to prevent accidental usage.
 */
export function useFieldState<T extends FieldValue = FieldValue>(
  _fieldId: string,
  _options?: UseFieldStateOptions<T>
): UseFieldStateReturn<T> {
  throw new Error(
    'useFieldState is not implemented yet. This hook will be available in M-005.'
  );
}
