/**
 * Form field components.
 *
 * These "wrapped" fields use FieldWrapper for consistent structure
 * and will gain AI state (isHighlighted, editSuggestion) in M-005.
 */

export { WrappedText } from './wrapped-text';
export { WrappedSelect } from './wrapped-select';
export { WrappedCheckbox } from './wrapped-checkbox';
export { WrappedRadio } from './wrapped-radio';

// Re-export shared utilities
export {
  useFieldIds,
  FieldWrapper,
  FieldError,
  getAriaProps,
  type FieldIds,
  type FieldWrapperProps,
} from './shared';
